using FluentValidation;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Gameplay.Contracts;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.Infrastructure.RateLimiting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Playlists.Application;

/// <summary>
/// Jouer un défi sur playlist : ouvert à qui a le lien (invité compris, **sans cookie**), puisque rien n'est écrit pour le joueur : pas de partie, pas de
/// série, pas de classement. La progression vit dans le navigateur ; le serveur ne fait que lire le défi, donner l'extrait de chaque morceau et corriger
/// une réponse. Pas de session, donc pas de plancher d'écoute vu par le serveur (le défi ne compte pour rien).
/// </summary>
public static class PlayChallenge
{
    /// <summary>Le refus commun des trois routes de jeu : un code inconnu, mal écrit ou supprimé, sans distinction.</summary>
    public static ProblemDetails NotFound() => PlaylistsProblems.ChallengeNotFound();
}

/// <summary>Ce que la page de jeu apprend du défi : son titre, le nombre de morceaux et le barème (paliers d'écoute et points).</summary>
public sealed record PlaylistChallengeView(
    string Code, string PlaylistTitle, int TrackCount, IReadOnlyList<decimal> AllowedDurationsSeconds, IReadOnlyList<PlaylistDurationScore> DurationScores);

public sealed record PlaylistDurationScore(decimal Seconds, int Score);

public static class GetPlaylistChallengeEndpoint
{
    public static Task<Challenge?> LoadAsync(string code, IChallengeStore store, CancellationToken ct) =>
        ChallengeCode.Normalize(code) is { } normalized ? store.FindByCodeAsync(normalized, ct) : Task.FromResult<Challenge?>(null);

    public static ProblemDetails Validate(Challenge? challenge) => challenge is null ? PlayChallenge.NotFound() : WolverineContinue.NoProblems;

    /// <summary>
    /// <c>GET /api/playlists/{code}</c> : le défi de ce lien (titre de la playlist, nombre de morceaux, barème), sans cookie. 404
    /// <c>playlists.challenge_not_found</c> pour un code inconnu, mal écrit ou d'un défi supprimé, sans distinction.
    /// </summary>
    [WolverineGet("/api/playlists/{code}", OperationId = "getPlaylistChallenge")]
    [EnableRateLimiting(RateLimitPolicies.PlaylistsPlay)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    public static PlaylistChallengeView Get([NotBody] Challenge challenge, PlaylistsRules rules) => new(
        challenge.Code, challenge.PlaylistTitle, challenge.Tracks.Count, rules.AllowedDurations,
        [.. rules.DurationScores.Select(s => new PlaylistDurationScore(s.Seconds, s.Score))]);
}

/// <param name="Position">Le rang du morceau dans le défi, de 1 à son nombre de morceaux.</param>
/// <param name="PreviewUrl">L'extrait de 30 s, signé et périssable (piège 14) ; vide si Deezer n'en a pas : le joueur passe le morceau.</param>
public sealed record PlaylistTrackSlot(int Position, string PreviewUrl);

public sealed record PlaylistPreviewsResponse(IReadOnlyList<PlaylistTrackSlot> Tracks);

/// <summary>Le défi et ce que Deezer a répondu pour ses extraits (nul si le défi n'existe pas : rien n'est demandé à Deezer).</summary>
public sealed record PreviewsLoad(Challenge? Challenge, PlaylistPreviews? Previews);

public static class GetPlaylistPreviewsEndpoint
{
    public static async Task<PreviewsLoad> LoadAsync(string code, IChallengeStore store, IPlaylistSource source, CancellationToken ct)
    {
        var challenge = await GetPlaylistChallengeEndpoint.LoadAsync(code, store, ct);
        if (challenge is null)
            return new PreviewsLoad(null, null);
        return new PreviewsLoad(challenge, await source.GetPreviewUrlsAsync([.. challenge.Tracks.Select(t => t.DeezerTrackId)], ct));
    }

    /// <summary>Un morceau sur lequel Deezer n'a pas répondu n'est pas « sans extrait » (piège 16) : 503, le front redemande, le joueur ne passe rien.</summary>
    public static ProblemDetails Validate(PreviewsLoad load) => load switch
    {
        { Challenge: null } => PlayChallenge.NotFound(),
        { Previews.Unavailable.Count: > 0 } => PlaylistsProblems.DeezerUnavailable(),
        _ => WolverineContinue.NoProblems,
    };

    /// <summary>
    /// <c>GET /api/playlists/{code}/previews</c> : l'adresse fraîche de l'extrait de chaque morceau, **par rang** (ni artiste, ni titre, ni identifiant
    /// Deezer). Rien n'est gardé : l'adresse est signée et expire au bout de 15 min, le front en redemande une au premier échec de lecture (piège 14).
    /// Un morceau sans extrait a une adresse vide.
    /// </summary>
    [WolverineGet("/api/playlists/{code}/previews", OperationId = "getPlaylistPreviews")]
    [EnableRateLimiting(RateLimitPolicies.PlaylistsPreview)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status503ServiceUnavailable)]
    public static PlaylistPreviewsResponse Get([NotBody] PreviewsLoad load) =>
        new([.. load.Challenge!.Tracks.OrderBy(t => t.Position).Select(t => new PlaylistTrackSlot(t.Position, load.Previews!.Urls.GetValueOrDefault(t.DeezerTrackId, string.Empty)))]);
}

/// <summary>
/// La réponse à un morceau. <paramref name="ListenedSeconds"/> est le palier **annoncé** (0 pour un morceau sans extrait que le joueur passe) ; le
/// serveur ne peut pas le vérifier (pas de session), il ne sert qu'au barème.
/// </summary>
public sealed record SubmitPlaylistAnswer(int Position, decimal ListenedSeconds, string? Artist, string? Title);

public sealed class SubmitPlaylistAnswerValidator : AbstractValidator<SubmitPlaylistAnswer>
{
    public SubmitPlaylistAnswerValidator()
    {
        RuleFor(x => x.Position).GreaterThan(0);
        RuleFor(x => x.Artist).MaximumLength(200);
        RuleFor(x => x.Title).MaximumLength(300);
    }
}

/// <summary>Ce que la réponse révèle, une fois donnée : la correction, les points et le morceau (nom, lien Deezer et pochette, jamais envoyés avant, piège 31).</summary>
public sealed record PlaylistAnswerResponse(
    bool ArtistCorrect, bool TitleCorrect, int Score, string CorrectArtist, string CorrectTitle, long DeezerTrackId, string? CoverUrl, decimal ListenedSeconds);

public static class SubmitPlaylistAnswerEndpoint
{
    public static Task<Challenge?> LoadAsync(string code, IChallengeStore store, CancellationToken ct) =>
        GetPlaylistChallengeEndpoint.LoadAsync(code, store, ct);

    public static ProblemDetails Validate(SubmitPlaylistAnswer request, Challenge? challenge, PlaylistsRules rules)
    {
        if (challenge is null)
            return PlayChallenge.NotFound();
        var knownPosition = request.Position >= 1 && request.Position <= challenge.Tracks.Count;
        var knownDuration = request.ListenedSeconds == 0 || rules.IsAllowedDuration(request.ListenedSeconds);
        return knownPosition && knownDuration ? WolverineContinue.NoProblems : PlaylistsProblems.InvalidAnswer();
    }

    /// <summary>
    /// <c>POST /api/playlists/{code}/answers</c> : corrige la réponse (artiste et titre séparément) et rend les points et le morceau. Toujours définitive :
    /// pas de seconde tentative ni d'indice dans ce mode. Sans cookie, rien n'est écrit pour le joueur ; seule la date de dernière partie du défi est tenue à
    /// jour (la purge en dépend). 400 <c>playlists.invalid_answer</c> (morceau hors défi, durée qui n'est pas un palier), 404
    /// <c>playlists.challenge_not_found</c>.
    /// </summary>
    [WolverinePost("/api/playlists/{code}/answers", OperationId = "submitPlaylistAnswer")]
    [EnableRateLimiting(RateLimitPolicies.PlaylistsPlay)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    public static PlaylistAnswerResponse Post(
        string code, SubmitPlaylistAnswer request, [NotBody] Challenge challenge, PlaylistsRules rules, IAnswerMatcher matcher, TimeProvider time)
    {
        var track = challenge.Tracks.Single(t => t.Position == request.Position);
        // Le titre montré (sans parenthèses ni crochets) est aussi accepté : le correcteur ignore déjà les parenthèses, c'est la même exigence.
        var names = new TrackNames(track.Artist, track.Title, [track.DisplayTitle]);
        var outcome = TrackRound.Start.Answer(request.ListenedSeconds, request.Artist, request.Title, names, matcher).Outcome!;
        challenge.MarkPlayed(time.GetUtcNow());
        return new PlaylistAnswerResponse(
            outcome.ArtistCorrect, outcome.TitleCorrect, rules.Scoring.Score(outcome), track.Artist, track.DisplayTitle, track.DeezerTrackId, track.CoverUrl,
            outcome.ListenedSeconds);
    }
}
