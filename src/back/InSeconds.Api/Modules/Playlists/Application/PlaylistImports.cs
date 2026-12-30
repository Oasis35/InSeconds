using FluentValidation;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Gameplay.Contracts;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.Infrastructure.RateLimiting;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Wolverine;
using Wolverine.Attributes;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Playlists.Application;

/// <summary>La playlist à convertir (Spotify, Apple Music) : son lien collé, ou un défi du joueur déjà tiré d'elle. L'un des deux.</summary>
/// <param name="Playlist">Le lien, tel que le joueur l'a collé.</param>
/// <param name="Code">Le code d'un de ses défis : sa playlist repasse en file quand sa liste n'est plus gardée (<c>playlists.preparation_needed</c>).</param>
public sealed record StartPlaylistImport(string? Playlist = null, string? Code = null);

public sealed class StartPlaylistImportValidator : AbstractValidator<StartPlaylistImport>
{
    public StartPlaylistImportValidator()
    {
        RuleFor(x => x.Playlist).Must((request, playlist) => string.IsNullOrWhiteSpace(playlist) != string.IsNullOrWhiteSpace(request.Code))
            .MaximumLength(CreatePlaylistChallengeValidator.MaxLength);
        RuleFor(x => x.Code).MaximumLength(CreatePlaylistChallengeValidator.MaxLength);
    }
}

/// <summary>Une préparation de « Tes playlists ». Rien qui identifie un morceau (piège 31).</summary>
/// <param name="Link">Le lien de la playlist, pour la relancer.</param>
/// <param name="Status"><c>waiting</c> (d'autres passent avant), <c>preparing</c> ou <c>failed</c>.</param>
/// <param name="Done">Les morceaux déjà cherchés, sur <paramref name="Total"/>.</param>
/// <param name="Ahead">Les préparations, tous joueurs, qui passent avant celle-ci (un nombre seul).</param>
/// <param name="ErrorCode">Pour <c>failed</c> : le code qu'aurait eu la création (<c>playlists.…</c>).</param>
public sealed record PlaylistImportResponse(
    Guid Id, string Link, string Title, string? CoverUrl, string Status, int Done, int Total, int Ahead = 0, string? ErrorCode = null)
{
    public const string Waiting = "waiting";
    public const string Preparing = "preparing";
    public const string Failed = "failed";

    public static async Task<IReadOnlyList<PlaylistImportResponse>> ListAsync(
        Guid playerId, IPlaylistImportStore imports, IPlaylistConversions conversions, TimeProvider time, CancellationToken ct)
    {
        var mine = await imports.ListAsync(playerId, ct);
        if (mine.Count == 0)
            return [];
        var now = time.GetUtcNow();
        var queue = await imports.PendingCreatedAtAsync(now, ct);
        return [.. mine.Select(i => From(i, now, queue, conversions.ProgressOf(i.Link)))];
    }

    public static PlaylistImportResponse From(PlaylistImport import, DateTimeOffset now, IReadOnlyList<DateTimeOffset> queue, ConversionProgress? progress)
    {
        if (!import.IsPending(now))
            return new(import.Id, import.Link, import.Title, import.CoverUrl, Failed, 0, import.TrackCount, 0, import.ErrorCode ?? PlaylistsErrorCodes.SourceUnavailable(PlaylistServices.Of(import.Link)));
        var ahead = queue.Count(at => at < import.CreatedAt);
        // Une conversion en cours de la même playlist (la sienne, ou celle d'un autre : elle servira aux deux) fait avancer la barre.
        if (progress is not null)
            return new(import.Id, import.Link, import.Title, import.CoverUrl, Preparing, progress.Done, progress.Total);
        return new(import.Id, import.Link, import.Title, import.CoverUrl, ahead > 0 ? Waiting : Preparing, 0, import.TrackCount, ahead);
    }
}

/// <param name="Missing">Le défi désigné n'existe pas ou n'est pas à ce joueur.</param>
/// <param name="Existing">La préparation de cette même playlist que le joueur a déjà.</param>
public sealed record ImportStart(bool Allowed, ConversionPreview? Preview, PlaylistImport? Existing = null, bool LimitReached = false, bool TooMany = false, bool Missing = false);

public static class StartPlaylistImportEndpoint
{
    public static async Task<ImportStart> LoadAsync(
        StartPlaylistImport request, ICurrentPlayer current, PlaylistsAccess playlistsAccess, IChallengeStore store, IPlaylistImportStore imports,
        IPlaylistConversions conversions, PlaylistsRules rules, TimeProvider time, CancellationToken ct)
    {
        var playerId = current.PlayerId!.Value;
        if (!await playlistsAccess.AllowsAsync(playerId, ct))
            return new ImportStart(false, null);
        if (await store.CountByCreatorAsync(playerId, ct) >= rules.MaxChallengesPerPlayer)
            return new ImportStart(true, null, LimitReached: true);
        var playlist = request.Playlist;
        if (!string.IsNullOrWhiteSpace(request.Code))
        {
            // Un autre code, ou le code d'un autre, répond pareil, sans dire qu'il existe.
            var challenge = ChallengeCode.Normalize(request.Code) is { } code ? await store.FindByCodeAsync(code, ct) : null;
            if (challenge?.CreatorId != playerId)
                return new ImportStart(true, null, Missing: true);
            playlist = challenge.SourceInput;
        }

        var preview = await conversions.PreviewAsync(playlist!, ct);
        if (preview is not ConversionPreview.Found found)
            return new ImportStart(true, preview);
        // Sous le verrou du créateur : un double toucher ne met pas deux fois la même playlist en file.
        await store.LockCreatorAsync(playerId, ct);
        var mine = await imports.ListAsync(playerId, ct);
        var existing = mine.FirstOrDefault(i => i.Link == found.Reference);
        var now = time.GetUtcNow();
        return new ImportStart(true, preview, existing, TooMany: existing?.IsPending(now) != true && mine.Count(i => i.IsPending(now)) >= PlaylistImport.MaxPerPlayer);
    }

    public static ProblemDetails Validate(ImportStart start) => start switch
    {
        { Allowed: false } => PlaylistsProblems.NotAllowed(),
        { LimitReached: true } => PlaylistsProblems.LimitReached(),
        { Missing: true } => PlaylistsProblems.ChallengeNotFound(),
        { Preview: ConversionPreview.Closed closed } => PlaylistsProblems.SourceClosed(closed.Service),
        { Preview: ConversionPreview.PrivateLink link } => PlaylistsProblems.PrivateLink(link.Service),
        { Preview: ConversionPreview.NotConvertible } => PlaylistsProblems.InvalidPlaylist(),
        { Preview: ConversionPreview.NotFound } => PlaylistsProblems.PlaylistNotFound(),
        { Preview: ConversionPreview.Unavailable down } => PlaylistsProblems.SourceUnavailable(down.Service),
        { TooMany: true } => PlaylistsProblems.TooManyImports(),
        _ => WolverineContinue.NoProblems,
    };

    /// <summary>
    /// <c>POST /api/playlists/imports</c> : met une playlist Spotify ou Apple Music en préparation (sa page est lue, rien n'est cherché chez Deezer dans la requête) ; le défi se crée en
    /// arrière-plan, une playlist à la fois, et apparaît dans « Tes playlists ». La même playlist redonne sa préparation. 403 <c>playlists.not_allowed</c>, 400
    /// <c>playlists.invalid_playlist</c> ou <c>playlists.apple_music_library_link</c>, 404 <c>playlists.playlist_not_found</c> ou <c>playlists.challenge_not_found</c>, 409
    /// <c>playlists.limit_reached</c>, <c>playlists.too_many_imports</c> ou <c>playlists.apple_music_closed</c>, 503 <c>playlists.spotify_unavailable</c> ou
    /// <c>playlists.apple_music_unavailable</c>, 429 au-delà de 10 en 10 minutes.
    /// </summary>
    [Authorize]
    [WolverinePost("/api/playlists/imports", OperationId = "startPlaylistImport")]
    [EnableRateLimiting(RateLimitPolicies.PlaylistsWrite)]
    [ProducesResponseType<PlaylistImportResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status503ServiceUnavailable)]
    public static (PlaylistImportResponse, OutgoingMessages) Post(
        StartPlaylistImport request, [NotBody] ImportStart start, ICurrentPlayer current, IPlaylistImportStore imports, IReservedNames reservedNames, TimeProvider time)
    {
        var found = (ConversionPreview.Found)start.Preview!;
        var now = time.GetUtcNow();
        var messages = new OutgoingMessages();
        var import = start.Existing;
        if (import is null)
        {
            import = PlaylistImport.Create(
                current.PlayerId!.Value, found.Reference, PlaylistTitles.Shown(found.Title, reservedNames), found.CoverUrl, found.TrackCount, now);
            imports.Add(import);
            messages.Add(new ImportPlaylist(import.Id));
        }
        else if (!import.IsPending(now))
        {
            import.Restart(now);
            messages.Add(new ImportPlaylist(import.Id));
        }

        return (PlaylistImportResponse.From(import, now, [], null), messages);
    }
}

public static class DeletePlaylistImportEndpoint
{
    public static async Task<ProblemDetails> ValidateAsync(Guid id, ICurrentPlayer current, IPlaylistImportStore imports, CancellationToken ct) =>
        (await imports.FindAsync(id, ct))?.CreatorId == current.PlayerId ? WolverineContinue.NoProblems : PlaylistsProblems.ImportNotFound();

    /// <summary>
    /// <c>DELETE /api/playlists/imports/{id}</c> : retire une préparation (en file, en cours ou en échec) ; son défi ne sera pas créé. 404
    /// <c>playlists.import_not_found</c> (inconnue ou d'un autre).
    /// </summary>
    [Authorize]
    [WolverineDelete("/api/playlists/imports/{id}", OperationId = "deletePlaylistImport")]
    [EnableRateLimiting(RateLimitPolicies.PlaylistsWrite)]
    [EmptyResponse]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    public static Task Delete(Guid id, IPlaylistImportStore imports, CancellationToken ct) => imports.DeleteAsync(id, ct);
}

public sealed record PlaylistImportsResponse(IReadOnlyList<PlaylistImportResponse> Imports);

public static class GetPlaylistImportsEndpoint
{
    /// <summary>
    /// <c>GET /api/playlists/imports</c> : les préparations du joueur et leur avancement, rien d'autre (aucune vérification lancée) : ce que l'écran relit toutes les 3 s tant
    /// qu'une playlist se prépare. « Tes playlists » les rend aussi.
    /// </summary>
    [Authorize]
    [WolverineGet("/api/playlists/imports", OperationId = "getPlaylistImports")]
    [EnableRateLimiting(RateLimitPolicies.PlaylistsImports)]
    [ProducesResponseType<PlaylistImportsResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    public static async Task<PlaylistImportsResponse> Get(
        ICurrentPlayer current, IPlaylistImportStore imports, IPlaylistConversions conversions, TimeProvider time, CancellationToken ct) =>
        new(await PlaylistImportResponse.ListAsync(current.PlayerId!.Value, imports, conversions, time, ct));
}

/// <summary>Le temps d'une conversion en file : ce que durent ensemble l'attente de la place, la conversion la plus longue et les essais.</summary>
public static class ConversionInQueue
{
    /// <summary>Un service sans réponse, ou une place tenue trop longtemps, est réessayé avant de le dire au joueur.</summary>
    public const int Attempts = 3;

    /// <summary>Le délai d'un message hors transaction qui convertit une playlist, en secondes : tous les essais, puis 300 morceaux au staging (4 min), avec de la marge.</summary>
    public const int TimeoutSeconds = 900;
}

/// <summary>Convertir une playlist en file (file séquentielle et durable : une à la fois, gardée au redémarrage).</summary>
public sealed record ImportPlaylist(Guid ImportId);

/// <summary>La conversion est faite (et gardée en cache) : créer le défi, dans sa transaction.</summary>
public sealed record CreateImportedPlaylist(Guid ImportId);

public static class ImportPlaylistHandler
{
    /// <summary>Le code qu'aurait eu la création, gardé sur la ligne en échec.</summary>
    public static string CodeOf(ProblemDetails problem, PlaylistImport import) =>
        problem.Extensions["code"] as string ?? PlaylistsErrorCodes.SourceUnavailable(PlaylistServices.Of(import.Link));

    /// <summary>
    /// La partie longue (la conversion attend son tour dans le quota Deezer), **hors transaction** : le début se voit tout de suite, aucune connexion ne reste ouverte,
    /// et un échec s'écrit sur la ligne.
    /// </summary>
    [NonTransactional]
    [MessageTimeout(ConversionInQueue.TimeoutSeconds)]
    public static async Task<CreateImportedPlaylist?> Handle(
        ImportPlaylist command, IPlaylistImportStore imports, IPlaylistSource source, PlaylistsRules rules, TimeProvider time, ILogger<PlaylistImport> logger, CancellationToken ct)
    {
        // Retirée par le joueur, déjà faite ou déjà en échec : rien à faire.
        if (await imports.FindAsync(command.ImportId, ct) is not { ErrorCode: null } import)
            return null;
        await imports.MarkStartedAsync(import.Id, time.GetUtcNow(), ct);
        PlaylistReading reading;
        try
        {
            reading = await source.ReadQueuedAsync(import.Link, rules.MaxPlaylistTracksRead, ct);
            // « Le service ne répond pas » couvre aussi une autre conversion qui tient la place trop longtemps : on retente avant de le dire au joueur. Une conversion partielle
            // (des recherches sans réponse de Deezer) est retentée aussi, et vaut mieux qu'un échec si les essais suivants ne donnent rien.
            for (var attempt = 1; attempt < ConversionInQueue.Attempts && reading is PlaylistReading.SourceUnavailable or PlaylistReading.Found { Playlist.Partial: true }; attempt++)
            {
                var again = await source.ReadQueuedAsync(import.Link, rules.MaxPlaylistTracksRead, ct);
                if (again is PlaylistReading.Found || reading is not PlaylistReading.Found)
                    reading = again;
            }
        }
        catch (Exception exception) when (!ct.IsCancellationRequested)
        {
            // Le type seul : un message d'erreur pourrait porter le lien (piège 36).
            PlaylistsLog.ImportFailed(logger, exception.GetType().Name);
            await imports.FailAsync(import.Id, PlaylistsErrorCodes.SourceUnavailable(PlaylistServices.Of(import.Link)), ct);
            return null;
        }

        if (PlaylistsProblems.ForReading(reading) is not { } problem)
            return new CreateImportedPlaylist(import.Id);
        await imports.FailAsync(import.Id, CodeOf(problem, import), ct);
        return null;
    }
}

public static class CreateImportedPlaylistHandler
{
    // La conversion vient d'être faite : la lecture ordinaire la reprend (même partielle), sans rien convertir dans la transaction.
    [MessageTimeout(300)]
    public static async Task Handle(
        CreateImportedPlaylist command, IPlaylistImportStore imports, PlaylistsAccess playlistsAccess, IChallengeStore store, IPoolAdditionStore additions,
        IPlaylistSource source, ITrackSubstitutions substitutions, ISeededShuffle shuffle, PlaylistsRules rules, IReservedNames reservedNames, TimeProvider time,
        ILogger<Challenge> logger, IPlaylistSourceStore sources, ITrackReleaseYears years, IPlaylistTitleMasks masks, CancellationToken ct)
    {
        // Retirée par le joueur, déjà faite ou déjà en échec : rien à faire.
        if (await imports.FindAsync(command.ImportId, ct) is not { ErrorCode: null } import)
            return;
        var creation = await ChallengeCreationFlow.LoadAsync(import.CreatorId, import.Link, playlistsAccess, store, additions, source, substitutions, rules, ct);
        var problem = ChallengeCreationFlow.Check(creation, rules);
        if (problem != WolverineContinue.NoProblems)
        {
            await imports.FailAsync(import.Id, ImportPlaylistHandler.CodeOf(problem, import), ct);
            return;
        }

        // Retirée pendant la conversion (par le joueur, ou avec son compte) : aucun défi.
        if (!await imports.DeleteAsync(import.Id, ct))
            return;
        await ChallengeCreationFlow.CreateAsync(creation, store, shuffle, rules, reservedNames, time, logger, years, masks, ct, sources);
    }
}
