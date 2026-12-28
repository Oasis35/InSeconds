using FluentValidation;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Gameplay.Contracts;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.Infrastructure.RateLimiting;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Playlists.Application;

/// <summary>
/// Le corps de la création d'une playlist faite à la main : les morceaux choisis chez Deezer (identifiants) et un nom facultatif.
/// </summary>
public sealed record CreateHandMadePlaylist(string? Title, IReadOnlyList<long> DeezerTrackIds);

public sealed class CreateHandMadePlaylistValidator : AbstractValidator<CreateHandMadePlaylist>
{
    /// <summary>Au plus autant de morceaux à la main qu'un créateur peut en garder sur une playlist (<see cref="PoolAddition.MaxPerPlaylist"/> est le plafond du pool).</summary>
    public const int MaxTracks = 50;

    public CreateHandMadePlaylistValidator()
    {
        RuleFor(x => x.Title).MaximumLength(Challenge.PlaylistTitleLength);
        RuleFor(x => x.DeezerTrackIds).NotNull().Must(ids => ids is { Count: > 0 and <= MaxTracks }).WithMessage($"Entre 1 et {MaxTracks} morceaux.");
        RuleForEach(x => x.DeezerTrackIds).GreaterThan(0);
        RuleFor(x => x.DeezerTrackIds).Must(ids => ids.Distinct().Count() == ids.Count).WithMessage("Un morceau ne compte qu'une fois.");
    }
}

public static class CreateHandMadePlaylistEndpoint
{
    /// <summary>Combien de morceaux on vérifie chez Deezer en même temps.</summary>
    private const int Parallelism = 5;

    public static async Task<ChallengeCreation> LoadAsync(
        CreateHandMadePlaylist request, ICurrentPlayer current, PlaylistsAccess playlistsAccess, IChallengeStore store, IPlaylistSource source, PlaylistsRules rules,
        CancellationToken ct)
    {
        ProblemDetails? refusal = null;
        var creation = await ChallengeCreationFlow.LoadAsync(
            current.PlayerId!.Value, playlistsAccess, store, rules,
            async () =>
            {
                var title = string.IsNullOrWhiteSpace(request.Title) ? Challenge.HandMadeTitle : request.Title.Trim();
                // Moins de cinq morceaux : le refus « pas assez de morceaux » suffit, sans interroger Deezer.
                if (request.DeezerTrackIds.Count < rules.MinPlayableTracks)
                    return new PlaylistReading.Found(new PlaylistContent(0, title, 0, []));
                var lookups = await LookUpAsync(request.DeezerTrackIds, source, ct);
                refusal = lookups.OfType<PlaylistTrackLookup.Unavailable>().Any() ? PlaylistsProblems.DeezerUnavailable()
                    : lookups.OfType<PlaylistTrackLookup.NotPlayable>().Any() ? PlaylistsProblems.TrackNotPlayable()
                    : null;
                var tracks = lookups.OfType<PlaylistTrackLookup.Found>().Select(f => f.Track).ToList();
                // Un identifiant négatif tiré au hasard : jamais celui d'une playlist Deezer, ni (à 63 bits près) celui d'une playlist Spotify.
                return new PlaylistReading.Found(new PlaylistContent(-Random.Shared.NextInt64(1L << 32, long.MaxValue), title, tracks.Count, tracks));
            },
            true, ct);
        return creation with { Refusal = refusal };
    }

    internal static async Task<PlaylistTrackLookup[]> LookUpAsync(IReadOnlyList<long> ids, IPlaylistSource source, CancellationToken ct)
    {
        using var gate = new SemaphoreSlim(Parallelism);
        return await Task.WhenAll(ids.Select(async id =>
        {
            await gate.WaitAsync(ct);
            try
            {
                return await source.GetTrackAsync(id, ct);
            }
            finally
            {
                gate.Release();
            }
        }));
    }

    public static ProblemDetails Validate(ChallengeCreation creation, PlaylistsRules rules) => ChallengeCreationFlow.Check(creation, rules);

    /// <summary>
    /// <c>POST /api/playlists/custom</c> : crée un défi sur une playlist composée à la main (de 5 à 50 morceaux cherchés chez Deezer, un nom facultatif) : cinq
    /// morceaux tirés et figés, les autres gardés pour « Tirer 5 autres » (comme les ajouts d'une playlist Spotify, jamais au catalogue du jeu). Mêmes refus que
    /// <c>POST /api/playlists</c> (403, 409 <c>playlists.not_enough_tracks</c> ou <c>playlists.limit_reached</c>, 429, 503), plus 409
    /// <c>playlists.track_not_playable</c> (un morceau sans extrait ou introuvable).
    /// </summary>
    [Authorize]
    [WolverinePost("/api/playlists/custom", OperationId = "createHandMadePlaylistChallenge")]
    [EnableRateLimiting(RateLimitPolicies.PlaylistsWrite)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status503ServiceUnavailable)]
    public static Task<PlaylistChallengeResponse> Post(
        CreateHandMadePlaylist request, [NotBody] ChallengeCreation creation, IChallengeStore store, IPoolAdditionStore additions, ISeededShuffle shuffle,
        PlaylistsRules rules, IReservedNames reservedNames, TimeProvider time, ILogger<Challenge> logger, ITrackReleaseYears years, IPlaylistTitleMasks masks, CancellationToken ct)
    {
        // Tous les morceaux choisis forment le pool de cette playlist : le tirage en prend cinq, « Tirer 5 autres » reprend dans le même pool.
        var playlist = ((PlaylistReading.Found)creation.Reading!).Playlist;
        var now = time.GetUtcNow();
        foreach (var track in playlist.Tracks)
            additions.Add(PoolAddition.Create(creation.PlayerId, playlist.PlaylistId, PoolAddition.KeyOf(track.Artist, track.Title), track, now));
        return ChallengeCreationFlow.CreateAsync(creation, store, shuffle, rules, reservedNames, time, logger, years, masks, ct);
    }
}

/// <param name="Allowed">Le joueur a l'accès au mode.</param>
/// <param name="Search">La recherche, faite seulement si le droit est accordé et la requête cherchable.</param>
public sealed record HandMadeSearch(bool Allowed, PlaylistSearch? Search);

public static class SearchHandMadeTracksEndpoint
{
    private const int Limit = 10;

    public static async Task<HandMadeSearch> LoadAsync(
        string? q, ICurrentPlayer current, PlaylistsAccess playlistsAccess, IPlaylistSource source, CancellationToken ct)
    {
        if (!await playlistsAccess.AllowsAsync(current.PlayerId!.Value, ct))
            return new HandMadeSearch(false, null);
        if (q is null || q.Trim().Length is < SearchPoolTracksEndpoint.MinQueryLength or > SearchPoolTracksEndpoint.MaxQueryLength)
            return new HandMadeSearch(true, null);
        // Le texte cherché n'est jamais journalisé (piège 36).
        return new HandMadeSearch(true, await source.SearchTracksAsync(q.Trim(), Limit, ct));
    }

    public static ProblemDetails Validate(HandMadeSearch loaded) => !loaded.Allowed ? PlaylistsProblems.NotAllowed()
        : loaded.Search is PlaylistSearch.Unavailable ? PlaylistsProblems.DeezerUnavailable()
        : WolverineContinue.NoProblems;

    /// <summary>
    /// <c>GET /api/playlists/tracks/search?q=</c> : cherche chez Deezer un morceau à mettre dans une playlist faite à la main (accès au mode). Seuls les morceaux
    /// avec un extrait sont rendus, avec son adresse (signée, périssable), sans pochette ; une requête trop courte ou trop longue rend une liste vide. 403
    /// <c>playlists.not_allowed</c>, 503 <c>playlists.deezer_unavailable</c>.
    /// </summary>
    [Authorize]
    [WolverineGet("/api/playlists/tracks/search", OperationId = "searchHandMadeTracks")]
    [EnableRateLimiting(RateLimitPolicies.CatalogueSearch)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status503ServiceUnavailable)]
    public static PlaylistSearchResponse Get([NotBody] HandMadeSearch loaded) =>
        new(loaded.Search is PlaylistSearch.Found found ? [.. found.Hits.Select(h => new PlaylistSearchHitResponse(h.DeezerTrackId, h.Artist, h.Title, h.PreviewUrl))] : []);
}
