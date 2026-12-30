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

/// <summary>
/// Ce que « retrouver un morceau perdu » a trouvé : le joueur, son droit, et le défi (à lui, tiré d'une playlist Spotify) dont il parle. Le défi
/// ne sert qu'à dire de quelle playlist il s'agit : l'identifiant stable et le créateur.
/// </summary>
/// <param name="Challenge"><c>null</c> : défi inconnu, mal écrit ou d'un autre joueur (même réponse, sans dire s'il existe).</param>
public sealed record PoolAccess(Guid PlayerId, bool Allowed, Challenge? Challenge)
{
    public bool IsConverted => Challenge is not null && PlaylistKind.IsConverted(PlaylistKind.Of(Challenge.HandMade, Challenge.OriginReference));

    /// <summary>Le premier refus, ou <c>null</c> : accès au mode, défi du joueur, défi tiré de Spotify.</summary>
    public ProblemDetails? Refusal() => this switch
    {
        { Allowed: false } => PlaylistsProblems.NotAllowed(),
        { Challenge: null } => PlaylistsProblems.ChallengeNotFound(),
        { IsConverted: false } => PlaylistsProblems.NotASpotifyPlaylist(),
        _ => null,
    };
}

public static class PoolAccessLoader
{
    public static async Task<PoolAccess> LoadAsync(string code, ICurrentPlayer current, PlaylistsAccess playlistsAccess, IChallengeStore store, CancellationToken ct)
    {
        var playerId = current.PlayerId!.Value;
        if (!await playlistsAccess.AllowsAsync(playerId, ct))
            return new PoolAccess(playerId, false, null);
        var challenge = ChallengeCode.Normalize(code) is { } normalized ? await store.FindByCodeAsync(normalized, ct) : null;
        return new PoolAccess(playerId, true, challenge is not null && challenge.CreatorId == playerId ? challenge : null);
    }
}

/// <summary>Un résultat de recherche jouable : l'identifiant Deezer, l'artiste, le titre et l'adresse (signée, 15 min) de l'extrait. Jamais de pochette.</summary>
public sealed record PlaylistSearchHitResponse(long DeezerTrackId, string Artist, string Title, string PreviewUrl);

public sealed record PlaylistSearchResponse(IReadOnlyList<PlaylistSearchHitResponse> Hits);

/// <param name="Access">Le droit et le défi.</param>
/// <param name="Search">La recherche, faite seulement si l'accès est accordé et la requête cherchable.</param>
public sealed record PoolSearch(PoolAccess Access, PlaylistSearch? Search);

public static class SearchPoolTracksEndpoint
{
    /// <summary>Une requête plus courte ne cherche rien de précis ; plus longue, ce n'est pas un titre.</summary>
    public const int MinQueryLength = 2;

    public const int MaxQueryLength = 100;

    private const int Limit = 10;

    public static async Task<PoolSearch> LoadAsync(
        string code, string? q, ICurrentPlayer current, PlaylistsAccess playlistsAccess, IChallengeStore store, IPlaylistSource source, CancellationToken ct)
    {
        var access = await PoolAccessLoader.LoadAsync(code, current, playlistsAccess, store, ct);
        if (access.Refusal() is not null || q is null || q.Trim().Length is < MinQueryLength or > MaxQueryLength)
            return new PoolSearch(access, null);
        // Le texte cherché n'est jamais journalisé (piège 36).
        return new PoolSearch(access, await source.SearchTracksAsync(q.Trim(), Limit, ct));
    }

    public static ProblemDetails Validate(PoolSearch loaded) => loaded.Access.Refusal() ?? (loaded.Search is PlaylistSearch.Unavailable ? PlaylistsProblems.DeezerUnavailable() : WolverineContinue.NoProblems);

    /// <summary>
    /// <c>GET /api/playlists/{code}/search?q=</c> : cherche chez Deezer un morceau à ajouter à la main au pool d'un défi tiré d'une playlist Spotify, réservé à
    /// son créateur (accès au mode). Seuls les morceaux avec un extrait sont rendus, avec son adresse (signée, périssable), sans pochette ; une requête trop
    /// courte ou trop longue rend une liste vide. 403 <c>playlists.not_allowed</c>, 404 <c>playlists.challenge_not_found</c> (défi inconnu ou d'un autre), 409
    /// <c>playlists.not_a_spotify_playlist</c>, 503 <c>playlists.deezer_unavailable</c>.
    /// </summary>
    [Authorize]
    [WolverineGet("/api/playlists/{code}/search", OperationId = "searchPlaylistTracks")]
    [EnableRateLimiting(RateLimitPolicies.CatalogueSearch)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status503ServiceUnavailable)]
    public static PlaylistSearchResponse Get([NotBody] PoolSearch loaded) =>
        new(loaded.Search is PlaylistSearch.Found found ? [.. found.Hits.Select(h => new PlaylistSearchHitResponse(h.DeezerTrackId, h.Artist, h.Title, h.PreviewUrl))] : []);
}

/// <summary>Le morceau retrouvé à la main (identifiant Deezer) et le morceau perdu de Spotify qu'il remplace (tel que Spotify le nomme).</summary>
public sealed record AddPoolTrack(long DeezerTrackId, string SourceArtist, string SourceTitle);

public sealed class AddPoolTrackValidator : AbstractValidator<AddPoolTrack>
{
    public AddPoolTrackValidator()
    {
        RuleFor(x => x.DeezerTrackId).GreaterThan(0);
        RuleFor(x => x.SourceArtist).NotEmpty().MaximumLength(PoolAddition.TextLength);
        RuleFor(x => x.SourceTitle).NotEmpty().MaximumLength(PoolAddition.TextLength);
    }
}

/// <param name="Existing">Les morceaux déjà ajoutés par ce créateur sur cette playlist.</param>
/// <param name="Track">Ce que Deezer dit du morceau, demandé seulement si l'accès est accordé et que la limite n'est pas atteinte.</param>
public sealed record PoolAddAttempt(PoolAccess Access, IReadOnlyList<PoolAddition> Existing, PlaylistTrackLookup? Track);

public static class AddPoolTrackEndpoint
{
    public static async Task<PoolAddAttempt> LoadAsync(
        string code, AddPoolTrack request, ICurrentPlayer current, PlaylistsAccess playlistsAccess, IChallengeStore store, IPoolAdditionStore additions,
        IPlaylistSource source, CancellationToken ct)
    {
        var access = await PoolAccessLoader.LoadAsync(code, current, playlistsAccess, store, ct);
        if (access.Refusal() is not null)
            return new PoolAddAttempt(access, [], null);
        // Deux ajouts simultanés se suivent : le second voit le premier (idempotence, plafond de 100).
        await additions.LockAsync(access.PlayerId, access.Challenge!.PlaylistId, ct);
        var existing = await additions.ListAsync(access.PlayerId, access.Challenge!.PlaylistId, ct);
        // Un morceau déjà ajouté ne coûte rien : ni appel chez Deezer, ni place de plus.
        if (existing.Any(a => a.DeezerTrackId == request.DeezerTrackId) || existing.Count >= PoolAddition.MaxPerPlaylist)
            return new PoolAddAttempt(access, existing, null);
        return new PoolAddAttempt(access, existing, await source.GetTrackAsync(request.DeezerTrackId, ct));
    }

    public static ProblemDetails Validate(AddPoolTrack request, PoolAddAttempt attempt)
    {
        if (attempt.Access.Refusal() is { } refusal)
            return refusal;
        if (attempt.Existing.Any(a => a.DeezerTrackId == request.DeezerTrackId))
            return WolverineContinue.NoProblems;
        return attempt switch
        {
            { Existing.Count: >= PoolAddition.MaxPerPlaylist } => PlaylistsProblems.AdditionsLimitReached(),
            { Track: PlaylistTrackLookup.Unavailable } => PlaylistsProblems.DeezerUnavailable(),
            { Track: PlaylistTrackLookup.Found } => WolverineContinue.NoProblems,
            _ => PlaylistsProblems.TrackNotPlayable(),
        };
    }

    /// <summary>
    /// <c>POST /api/playlists/{code}/additions</c> : ajoute au pool d'un défi tiré d'une playlist Spotify un morceau retrouvé à la main chez Deezer à la place
    /// d'un morceau perdu. Il compte pour les prochains tirages (« Tirer 5 autres ») de ce créateur sur cette playlist ; les défis déjà tirés ne changent pas.
    /// Répéter l'ajout d'un même morceau ne fait rien. 403 <c>playlists.not_allowed</c>, 404 <c>playlists.challenge_not_found</c>, 409
    /// <c>playlists.not_a_spotify_playlist</c>, <c>playlists.track_not_playable</c> ou <c>playlists.additions_limit_reached</c>, 503 <c>playlists.deezer_unavailable</c>.
    /// </summary>
    [Authorize]
    [WolverinePost("/api/playlists/{code}/additions", OperationId = "addPlaylistTrack")]
    [EmptyResponse]
    [EnableRateLimiting(RateLimitPolicies.CatalogueSearch)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status503ServiceUnavailable)]
    public static void Post(AddPoolTrack request, [NotBody] PoolAddAttempt attempt, IPoolAdditionStore additions, TimeProvider time)
    {
        if (attempt.Existing.Any(a => a.DeezerTrackId == request.DeezerTrackId))
            return;
        var found = (PlaylistTrackLookup.Found)attempt.Track!;
        additions.Add(PoolAddition.Create(
            attempt.Access.PlayerId, attempt.Access.Challenge!.PlaylistId, PoolAddition.KeyOf(request.SourceArtist, request.SourceTitle), found.Track, time.GetUtcNow()));
    }
}
