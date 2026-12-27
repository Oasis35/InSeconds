using System.Net;
using System.Text;
using FluentValidation;
using InSeconds.Api.Infrastructure.Errors;
using InSeconds.Api.Infrastructure.Hosting;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.Infrastructure.Email;
using InSeconds.Infrastructure.Http;
using InSeconds.Infrastructure.RateLimiting;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Options;
using Wolverine.Attributes;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Playlists.Application;

/// <summary>« Signaler un problème » sur une playlist : ce que le joueur a écrit, et ce que son application dit d'elle-même.</summary>
public sealed record ReportPlaylistProblem(string Message, ReportClient Client);

public sealed class ReportPlaylistProblemValidator : AbstractValidator<ReportPlaylistProblem>
{
    public const int MaxMessageLength = 2000;

    public ReportPlaylistProblemValidator()
    {
        RuleFor(x => x.Message).Must(m => !string.IsNullOrWhiteSpace(m)).MaximumLength(MaxMessageLength);
        RuleFor(x => x.Client).NotNull();
        RuleFor(x => x.Client.AppVersion).MaximumLength(80).When(x => x.Client is not null);
        RuleFor(x => x.Client.Language).MaximumLength(10).When(x => x.Client is not null);
        RuleFor(x => x.Client.Device).MaximumLength(100).When(x => x.Client is not null);
    }
}

/// <param name="Contact">Le compte du joueur ; <c>null</c> pour un invité.</param>
/// <param name="Playlist">Ce que la fiche de l'admin sait de la playlist ; <c>null</c> : lien inconnu, mal écrit ou d'un autre joueur (même réponse, sans dire s'il existe).</param>
/// <param name="LatestCode">Le code du défi le plus récent de la playlist (celui du lien peut être plus ancien).</param>
public sealed record PlaylistReportContext(Guid PlayerId, AccountContact? Contact, GetAdminPlaylistEndpoint.Loaded? Playlist = null, string? LatestCode = null);

public static class ReportPlaylistProblemEndpoint
{
    /// <summary>Le joueur attend la réponse : au-delà, l'envoi est un échec qu'il peut réessayer.</summary>
    public static readonly TimeSpan SendTimeout = TimeSpan.FromSeconds(15);

    public static async Task<PlaylistReportContext> LoadAsync(
        string code, ICurrentPlayer current, IPlayerDirectory players, IChallengeStore challenges, IPlaylistAdminQueries queries, IPlaylistSourceStore sources, ITrackSubstitutions substitutions,
        IPlaylistSource source, PlaylistsRules rules, IPlaylistTitleMasks masks, CancellationToken ct)
    {
        var playerId = current.PlayerId!.Value;
        if (await players.FindContactAsync(playerId, ct) is not { } contact)
            return new PlaylistReportContext(playerId, null);
        var challenge = ChallengeCode.Normalize(code) is { } normalized ? await challenges.FindByCodeAsync(normalized, ct) : null;
        if (challenge is null || challenge.CreatorId != playerId)
            return new PlaylistReportContext(playerId, contact);

        // La même lecture que la fiche de l'admin : ni Deezer ni Spotify ne sont appelés, rien n'est écrit.
        var playlist = await GetAdminPlaylistEndpoint.LoadAsync(challenge.Id, queries, sources, substitutions, source, challenges, rules, masks, ct);
        if (playlist.Detail is not { } detail)
            return new PlaylistReportContext(playerId, contact);
        var latest = detail.Row.ChallengeId == challenge.Id ? challenge : await challenges.FindAsync(detail.Row.ChallengeId, ct);
        return new PlaylistReportContext(playerId, contact, playlist, latest?.Code ?? challenge.Code);
    }

    public static ProblemDetails Validate(PlaylistReportContext context) => context switch
    {
        { Contact: null } => PlaylistsProblems.NotAllowed(),
        { Playlist: null } => PlaylistsProblems.ChallengeNotFound(),
        _ => WolverineContinue.NoProblems,
    };

    /// <summary>
    /// <c>POST /api/playlists/{code}/report</c> : le créateur d'une playlist signale un problème. Un mail part tout de suite à <c>Playlists:ReportEmail</c>, avec le seul message
    /// du joueur, l'adresse de son compte en « Répondre à » et un diagnostic technique en pièce jointe (<see cref="PlaylistReportDiagnostic"/>). Rien n'est gardé en base ni mis en
    /// file (le message y resterait) : l'envoi raté se dit, le joueur réessaie. 403 <c>playlists.not_allowed</c> (invité), 404 <c>playlists.challenge_not_found</c> (lien inconnu
    /// ou d'un autre), 503 <c>playlists.report_failed</c>.
    /// </summary>
    // Hors transaction : aucune écriture, et une transaction resterait ouverte pendant l'appel à Brevo.
    [NonTransactional]
    [Authorize]
    [WolverinePost("/api/playlists/{code}/report", OperationId = "reportPlaylistProblem")]
    [EnableRateLimiting(RateLimitPolicies.PlaylistsReport)]
    // Par IP aussi : le quota d'envoi des mails est celui des liens de connexion, plusieurs comptes d'une même machine ne doivent pas le vider.
    [IpCap(IpCaps.Report)]
    [EmptyResponse]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status503ServiceUnavailable)]
    public static async Task Post(
        ReportPlaylistProblem request, [NotBody] PlaylistReportContext context, HttpContext http, IEmailSender sender, PlaylistsRules rules, IOptions<AppOptions> app, TimeProvider time,
        ILogger<ReportPlaylistProblem> logger, CancellationToken ct)
    {
        var message = Compose(
            rules.ReportEmail, request, context, ProblemDetailsSetup.CurrentTraceId(http), DeviceLabel.From(http.Request.Headers.UserAgent), app.Value, time.GetUtcNow());
        var challengeId = context.Playlist!.Detail!.Row.ChallengeId;

        using var timeout = new CancellationTokenSource(SendTimeout, time);
        using var either = CancellationTokenSource.CreateLinkedTokenSource(ct, timeout.Token);
        try
        {
            await sender.SendAsync(message, either.Token);
        }
        // Une requête abandonnée par le joueur remonte telle quelle ; tout le reste, délai compris, est un envoi raté.
        catch (Exception exception) when (!ct.IsCancellationRequested)
        {
            PlaylistsLog.ReportFailed(logger, challengeId, exception.GetType().Name);
            throw new PlaylistReportFailedException();
        }
        PlaylistsLog.ReportSent(logger, challengeId);
    }

    /// <summary>Le mail : l'objet ne porte que l'identifiant interne (il est journalisé), le corps que le message du joueur, tout le reste est dans la pièce jointe.</summary>
    internal static EmailMessage Compose(
        string to, ReportPlaylistProblem request, PlaylistReportContext context, string traceId, string? browser, AppOptions app, DateTimeOffset now)
    {
        var (contact, loaded) = (context.Contact!, context.Playlist!);
        var row = loaded.Detail!.Row;
        var diagnostic = new PlaylistReportDiagnostic(
            now, traceId, context.PlayerId, contact.Pseudo, GetAdminPlaylistEndpoint.Summarize(loaded, new Dictionary<Guid, string>(), now), row.PlaylistId, context.LatestCode!,
            GetAdminPlaylistEndpoint.OriginUrl(row, loaded.OriginReference), app.Link($"/admin/playlists?playlist={row.ChallengeId}"), loaded.Silent, request.Client, browser);
        // L'indicateur d'encodage en tête : sans lui, certains lecteurs de texte affichent mal les accents.
        byte[] file = [.. Encoding.UTF8.GetPreamble(), .. Encoding.UTF8.GetBytes(diagnostic.Render())];
        return new EmailMessage(
            to, $"Signalement playlist n° {row.ChallengeId}", $"<p>{WebUtility.HtmlEncode(request.Message.Trim()).ReplaceLineEndings("<br>")}</p>", contact.Email,
            [new EmailAttachment(PlaylistReportDiagnostic.FileName, file)]);
    }
}

/// <summary>Le mail d'un signalement n'est pas parti. Sans le détail : le journal dit la cause, jamais ce qu'il contenait.</summary>
public sealed class PlaylistReportFailedException() : Exception("Le signalement n'a pas pu être envoyé.");

/// <summary>Rend <see cref="PlaylistReportFailedException"/> en 503 <c>playlists.report_failed</c>, au format des autres erreurs.</summary>
internal sealed class PlaylistReportFailedExceptionHandler(IProblemDetailsService problemDetails) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext httpContext, Exception exception, CancellationToken cancellationToken)
    {
        if (exception is not PlaylistReportFailedException)
            return false;
        var problem = PlaylistsProblems.ReportFailed();
        httpContext.Response.StatusCode = problem.Status!.Value;
        return await problemDetails.TryWriteAsync(new ProblemDetailsContext { HttpContext = httpContext, ProblemDetails = problem, Exception = exception });
    }
}
