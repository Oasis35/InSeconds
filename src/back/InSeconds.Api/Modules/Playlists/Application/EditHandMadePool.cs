using FluentValidation;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.Infrastructure.RateLimiting;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Playlists.Application;

/// <summary>Un morceau de la liste d'une playlist faite à la main : son identifiant Deezer, l'artiste, le titre et s'il n'a plus d'extrait. Jamais de pochette.</summary>
public sealed record HandMadePoolTrackResponse(long DeezerTrackId, string Artist, string Title, bool Silent);

/// <summary>La liste éditable d'une playlist faite à la main : son nom et ses morceaux, dans l'ordre où ils ont été ajoutés.</summary>
public sealed record HandMadePoolResponse(string Title, IReadOnlyList<HandMadePoolTrackResponse> Tracks);

/// <summary>Ce que l'édition d'une playlist à la main a trouvé : le droit et le défi (à lui, composé à la main), et ce que la lecture a rendu.</summary>
/// <param name="Access">Le droit et le défi (<c>null</c> : inconnu, ou d'un autre joueur).</param>
/// <param name="Existing">Les morceaux déjà dans la liste.</param>
/// <param name="Lookups">Ce que Deezer dit des morceaux nouveaux (ceux qui ne sont pas déjà dans la liste), seulement si l'accès est accordé.</param>
public sealed record HandMadeEdit(PoolAccess Access, IReadOnlyList<PoolAddition> Existing, IReadOnlyList<PlaylistTrackLookup> Lookups)
{
    /// <summary>Le premier refus, ou <c>null</c> : droit testeur, défi du joueur, défi composé à la main.</summary>
    public ProblemDetails? Refusal() => Access switch
    {
        { Allowed: false } => PlaylistsProblems.NotAllowed(),
        { Challenge: null } => PlaylistsProblems.ChallengeNotFound(),
        { Challenge.HandMade: false } => PlaylistsProblems.NotAHandMadePlaylist(),
        _ => null,
    };
}

public static class HandMadePoolLoader
{
    /// <summary>L'accès à la liste d'une playlist faite à la main : mêmes règles que celui des morceaux à retrouver, avec l'autre sorte de défi.</summary>
    public static async Task<HandMadeEdit> LoadAsync(
        string code, ICurrentPlayer current, PlaylistsAccess playlistsAccess, IChallengeStore store, IPoolAdditionStore additions, CancellationToken ct)
    {
        var access = await PoolAccessLoader.LoadAsync(code, current, playlistsAccess, store, ct);
        var edit = new HandMadeEdit(access, [], []);
        if (edit.Refusal() is not null)
            return edit;
        return edit with { Existing = await additions.ListAsync(access.PlayerId, access.Challenge!.PlaylistId, ct) };
    }
}

public static class GetHandMadePoolEndpoint
{
    public static Task<HandMadeEdit> LoadAsync(
        string code, ICurrentPlayer current, PlaylistsAccess playlistsAccess, IChallengeStore store, IPoolAdditionStore additions, CancellationToken ct) =>
        HandMadePoolLoader.LoadAsync(code, current, playlistsAccess, store, additions, ct);

    public static ProblemDetails Validate(HandMadeEdit loaded) => loaded.Refusal() ?? WolverineContinue.NoProblems;

    /// <summary>
    /// <c>GET /api/playlists/{code}/pool</c> : la liste d'une playlist composée à la main, réservée à son créateur (droit testeur), pour l'éditer : nom, et pour chaque
    /// morceau l'identifiant Deezer, l'artiste, le titre et s'il n'a plus d'extrait. Aucun appel chez Deezer, aucune pochette. 403 <c>playlists.not_allowed</c>, 404
    /// <c>playlists.challenge_not_found</c> (défi inconnu ou d'un autre), 409 <c>playlists.not_a_hand_made_playlist</c>.
    /// </summary>
    [Authorize]
    [WolverineGet("/api/playlists/{code}/pool", OperationId = "getHandMadePool")]
    [EnableRateLimiting(RateLimitPolicies.PlaylistsRead)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    public static HandMadePoolResponse Get([NotBody] HandMadeEdit loaded) =>
        new(loaded.Access.Challenge!.PlaylistTitle,
            [.. loaded.Existing.Select(a => new HandMadePoolTrackResponse(a.DeezerTrackId, a.Artist, a.Title, a.PreviewState == PreviewState.Silent))]);
}

/// <summary>La liste complète d'une playlist faite à la main après l'édition : les identifiants Deezer des morceaux (50 au plus, au moins le minimum de jouables) et, si on le change, un nom.</summary>
public sealed record EditHandMadePool(string? Title, IReadOnlyList<long> DeezerTrackIds);

public sealed class EditHandMadePoolValidator : AbstractValidator<EditHandMadePool>
{
    public EditHandMadePoolValidator()
    {
        RuleFor(x => x.Title).MaximumLength(Challenge.PlaylistTitleLength);
        RuleFor(x => x.DeezerTrackIds).NotNull().Must(ids => ids is { Count: > 0 and <= CreateHandMadePlaylistValidator.MaxTracks })
            .WithMessage($"Entre 1 et {CreateHandMadePlaylistValidator.MaxTracks} morceaux.");
        RuleFor(x => x.DeezerTrackIds).Must(ids => ids.Distinct().Count() == ids.Count).When(x => x.DeezerTrackIds is not null).WithMessage("Un morceau ne compte qu'une fois.");
        RuleForEach(x => x.DeezerTrackIds).GreaterThan(0).When(x => x.DeezerTrackIds is not null);
    }
}

public static class EditHandMadePoolEndpoint
{
    public static async Task<HandMadeEdit> LoadAsync(
        string code, EditHandMadePool request, ICurrentPlayer current, PlaylistsAccess playlistsAccess, IChallengeStore store, IPoolAdditionStore additions,
        IPlaylistSource source, PlaylistsRules rules, CancellationToken ct)
    {
        var access = await PoolAccessLoader.LoadAsync(code, current, playlistsAccess, store, ct);
        var edit = new HandMadeEdit(access, [], []);
        if (edit.Refusal() is not null)
            return edit;
        // Deux enregistrements simultanés se suivent : le second part de la liste que laisse le premier.
        await additions.LockAsync(access.PlayerId, access.Challenge!.PlaylistId, ct);
        var existing = await additions.ListAsync(access.PlayerId, access.Challenge!.PlaylistId, ct);
        // Moins que le minimum : le refus « pas assez de morceaux » suffit, sans interroger Deezer.
        if (request.DeezerTrackIds.Count < rules.MinPlayableTracks)
            return edit with { Existing = existing };
        // Un morceau déjà dans la liste garde son état et ne coûte aucun appel chez Deezer : seuls les nouveaux sont lus.
        var known = existing.Select(a => a.DeezerTrackId).ToHashSet();
        var added = request.DeezerTrackIds.Where(id => !known.Contains(id)).ToList();
        return edit with { Existing = existing, Lookups = await CreateHandMadePlaylistEndpoint.LookUpAsync(added, source, ct) };
    }

    public static ProblemDetails Validate(EditHandMadePool request, HandMadeEdit loaded, PlaylistsRules rules)
    {
        if (loaded.Refusal() is { } refusal)
            return refusal;
        if (request.DeezerTrackIds.Count < rules.MinPlayableTracks)
            return PlaylistsProblems.NotEnoughTracks(rules.MinPlayableTracks);
        return loaded.Lookups switch
        {
            _ when loaded.Lookups.OfType<PlaylistTrackLookup.Unavailable>().Any() => PlaylistsProblems.DeezerUnavailable(),
            _ when loaded.Lookups.OfType<PlaylistTrackLookup.NotPlayable>().Any() => PlaylistsProblems.TrackNotPlayable(),
            _ => WolverineContinue.NoProblems,
        };
    }

    /// <summary>
    /// <c>PUT /api/playlists/{code}/pool</c> : remplace la liste d'une playlist composée à la main (jusqu'à 50 morceaux, au moins le minimum de jouables, un nom facultatif), réservé à son créateur
    /// (droit testeur). Un morceau resté dans la liste garde son état ; un morceau retiré (un sans extrait qu'on remplace, par exemple) disparaît sans trace ; seuls
    /// les morceaux nouveaux sont vérifiés chez Deezer. Les défis déjà tirés ne changent pas (ni leurs morceaux, ni leurs parties) : la liste compte pour les prochains
    /// « Tirer 5 autres ». Un nouveau nom s'applique à tous les défis de la playlist. 400, 403 <c>playlists.not_allowed</c>, 404 <c>playlists.challenge_not_found</c>, 409
    /// <c>playlists.not_a_hand_made_playlist</c>, <c>playlists.not_enough_tracks</c> ou <c>playlists.track_not_playable</c>, 503 <c>playlists.deezer_unavailable</c>.
    /// </summary>
    [Authorize]
    [WolverinePut("/api/playlists/{code}/pool", OperationId = "editHandMadePool")]
    [EmptyResponse]
    [EnableRateLimiting(RateLimitPolicies.PlaylistsWrite)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status503ServiceUnavailable)]
    public static async Task Post(
        EditHandMadePool request, [NotBody] HandMadeEdit loaded, IChallengeStore store, IPoolAdditionStore additions, IRefreshJournal journal, IReservedNames reservedNames, TimeProvider time,
        CancellationToken ct)
    {
        var playerId = loaded.Access.PlayerId;
        var challenge = loaded.Access.Challenge!;
        var now = time.GetUtcNow();
        await additions.DeleteExceptAsync(playerId, challenge.PlaylistId, request.DeezerTrackIds, ct);
        foreach (var lookup in loaded.Lookups.OfType<PlaylistTrackLookup.Found>())
            additions.Add(PoolAddition.Create(playerId, challenge.PlaylistId, PoolAddition.KeyOf(lookup.Track.Artist, lookup.Track.Title), lookup.Track, now));
        // Le journal de la playlist : les morceaux retirés et ajoutés par cette édition (rien si la liste ne change pas).
        List<RefreshChangeEntry> edits =
        [
            .. loaded.Existing.Where(e => !request.DeezerTrackIds.Contains(e.DeezerTrackId)).Select(e => new RefreshChangeEntry(e.DeezerTrackId, e.Artist, e.Title, RefreshChangeKind.Removed)),
            .. loaded.Lookups.OfType<PlaylistTrackLookup.Found>().DistinctBy(l => l.Track.DeezerTrackId).Select(l => new RefreshChangeEntry(l.Track.DeezerTrackId, l.Track.Artist, l.Track.Title, RefreshChangeKind.Added)),
        ];
        if (edits.Count > 0)
            await journal.RecordAsync(new RefreshRunEntry(challenge.PlaylistId, RefreshScope.Pool, now, false, false, null, null, null, null, null, null, edits), ct);
        if (!string.IsNullOrWhiteSpace(request.Title))
        {
            var shown = request.Title.Trim();
            await store.RenamePlaylistAsync(playerId, challenge.PlaylistId, reservedNames.IsReserved(shown) ? Challenge.GenericTitle : shown, ct);
        }
    }
}
