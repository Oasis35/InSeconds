using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.Infrastructure.RateLimiting;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Playlists.Application;

/// <summary>Un titre qui ne sortira pas dans le jeu. Jamais d'identifiant Deezer ni de pochette.</summary>
/// <param name="CanFind">Perdu à la conversion d'une playlist Spotify : son créateur peut le chercher chez Deezer (<c>GET /api/playlists/{code}/search</c>) et l'ajouter.</param>
public sealed record UnavailablePlaylistTrackResponse(string Artist, string Title, bool CanFind);

/// <param name="Tracks">Les titres indisponibles ; <c>null</c> quand la liste d'une playlist Deezer ou Spotify n'est pas en cache : on ne sait pas, ce qui n'est pas « aucun ».</param>
/// <param name="AnnouncedTracks">Le nombre de titres de la playlist, au plus ce qu'on en lit (<c>Playlists:MaxPlaylistTracksRead</c>) : la part indisponible se juge dessus ; <c>null</c> si inconnu.</param>
/// <param name="SourceCapped">Spotify a rendu son maximum (100) : la playlist en a sans doute davantage, que nous ne pouvons pas lire.</param>
public sealed record UnavailablePlaylistTracksResponse(IReadOnlyList<UnavailablePlaylistTrackResponse>? Tracks, int? AnnouncedTracks, bool SourceCapped);

/// <param name="Access">Le droit et le défi (<c>null</c> : inconnu, ou d'un autre joueur).</param>
public sealed record UnavailablePlaylistTracksLoaded(PoolAccess Access, UnavailablePlaylistTracksResponse? Response = null)
{
    /// <summary>Le premier refus, ou <c>null</c> : droit testeur, défi du joueur. Toute sorte de playlist convient.</summary>
    public ProblemDetails? Refusal() => Access switch
    {
        { Allowed: false } => PlaylistsProblems.NotAllowed(),
        { Challenge: null } => PlaylistsProblems.ChallengeNotFound(),
        _ => null,
    };
}

public static class GetUnavailablePlaylistTracksEndpoint
{
    public static async Task<UnavailablePlaylistTracksLoaded> LoadAsync(
        string code, ICurrentPlayer current, PlaylistsAccess playlistsAccess, IChallengeStore store, IPoolAdditionStore additions, IPlaylistSourceStore sources,
        ITrackSubstitutions substitutions, IPlaylistSource source, PlaylistsRules rules, CancellationToken ct)
    {
        var loaded = new UnavailablePlaylistTracksLoaded(await PoolAccessLoader.LoadAsync(code, current, playlistsAccess, store, ct));
        if (loaded.Refusal() is not null)
            return loaded;

        var challenge = loaded.Access.Challenge!;
        var pool = (await additions.ListAsync(challenge.CreatorId, challenge.PlaylistId, ct))
            .Select(a => new PooledTrack(a.DeezerTrackId, a.Artist, a.Title, !a.IsDrawable, a.SourceKey)).ToList();
        var applied = await substitutions.PeekAsync([.. pool.Where(p => p.Silent).Select(p => p.DeezerTrackId)], ct);
        if (challenge.HandMade)
            return loaded with { Response = ToResponse(UnavailableTracks.Of("hand", null, pool, applied), pool.Count, false) };

        // Ouvrir le « i » n'appelle ni Deezer ni Spotify et n'écrit rien : seulement ce que le cache garde de la liste.
        var content = await source.PeekAsync(challenge.PlaylistId, challenge.OriginReference, rules.MaxPlaylistTracksRead, ct);
        var announced = content?.AnnouncedTrackCount ?? (await sources.FindAsync([challenge.PlaylistId], ct)).GetValueOrDefault(challenge.PlaylistId)?.AnnouncedTracks;
        var kind = challenge.OriginReference is null ? "deezer" : "spotify";
        return loaded with
        {
            Response = ToResponse(
                UnavailableTracks.Of(kind, content, pool, applied), announced is { } size ? Math.Min(size, rules.MaxPlaylistTracksRead) : null,
                content?.SourceTracks >= PlaylistContent.ConversionTrackLimit),
        };
    }

    public static ProblemDetails Validate(UnavailablePlaylistTracksLoaded loaded) => loaded.Refusal() ?? WolverineContinue.NoProblems;

    /// <summary>
    /// <c>GET /api/playlists/{code}/unavailable</c> : les titres d'une playlist qui ne sortiront pas dans le jeu (artiste et titre), pour le « i » de « Tes playlists » ; <c>tracks</c> vaut
    /// <c>null</c> quand la liste n'est pas en cache. Réservé à son créateur : 404 <c>playlists.challenge_not_found</c> pour un code inconnu comme pour le défi d'un autre, 403
    /// <c>playlists.not_allowed</c> sans le droit testeur. N'appelle jamais Deezer ni Spotify et n'écrit rien.
    /// Piège 31 : aucun de ces titres ne se tire, et un titre muet qui a une version jouable (celle qui sort) n'y figure pas ; la réponse ne dit rien d'un défi ni de ses morceaux.
    /// </summary>
    [Authorize]
    [WolverineGet("/api/playlists/{code}/unavailable", OperationId = "getUnavailablePlaylistTracks")]
    [EnableRateLimiting(RateLimitPolicies.PlaylistsRead)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    public static UnavailablePlaylistTracksResponse Get([NotBody] UnavailablePlaylistTracksLoaded loaded) => loaded.Response!;

    private static UnavailablePlaylistTracksResponse ToResponse(IReadOnlyList<UnavailableTrack>? tracks, int? announced, bool sourceCapped) =>
        new(tracks?.Select(t => new UnavailablePlaylistTrackResponse(t.Artist, t.Title, t.CanFind)).ToList(), announced, sourceCapped);
}
