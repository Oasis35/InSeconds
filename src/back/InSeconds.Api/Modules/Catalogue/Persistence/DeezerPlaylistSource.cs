using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Deezer;
using Microsoft.Extensions.Options;

namespace InSeconds.Api.Modules.Catalogue.Persistence;

/// <summary>
/// Lit une playlist Deezer pour un mode : l'entrée se lit par
/// <see cref="PlaylistInput.ResolveAsync"/>, puis le titre et les morceaux par <see cref="CachedTrackListSource"/> (gardés selon <see cref="DeezerOptions.EffectiveCache"/>, en mémoire puis en base dans <c>infra.deezer_cache</c>). Aucune adresse d'extrait n'est gardée : elles sont
/// signées pour 15 min, chaque demande en redemande de fraîches (piège 14), au plus <see cref="DeezerTrackPreviews.MaxParallelLookups"/> à la fois (piège 16).
/// </summary>
public sealed class DeezerPlaylistSource(
    CachedTrackListSource lists,
    ITrackListSource rawLists,
    CachedTrackSearch search,
    ITrackMetadataSource tracks,
    IShortLinkResolver shortLinks,
    IPreviewProvider previews,
    IOptionsMonitor<CatalogueOptions> options,
    // Facultatif pour les constructions à la main des tests (sans remplacement) ; le conteneur le fournit toujours (CatalogueModule).
    ITrackSubstitutions? substitutions = null) : IPlaylistSource, IPlaylistSourceAdapter
{
    /// <summary>Le plafond de lecture : une playlist plus longue est lue jusqu'à là, dans l'ordre de Deezer.</summary>
    internal const int MaxTracksCap = DeezerClient.MaxPlaylistTracks;

    public async Task<PlaylistReading> ReadAsync(string input, int maxTracks, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(input);

        ArgumentOutOfRangeException.ThrowIfLessThanOrEqual(maxTracks, 0);

        var resolution = await PlaylistInput.ResolveAsync(input, shortLinks, ct);
        switch (resolution.Outcome)
        {
            case PlaylistIdOutcome.NotAPlaylist:
                return new PlaylistReading.NotAPlaylist();
            case PlaylistIdOutcome.Unavailable:
                return new PlaylistReading.Unavailable();
        }

        return await ReadResolvedAsync(resolution.PlaylistId, maxTracks, ct);
    }

    public async Task<PlaylistReading> ReadCachedAsync(string input, int maxTracks, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(input);
        ArgumentOutOfRangeException.ThrowIfLessThanOrEqual(maxTracks, 0);

        var resolution = await PlaylistInput.ResolveAsync(input, shortLinks, ct);
        switch (resolution.Outcome)
        {
            case PlaylistIdOutcome.NotAPlaylist:
                return new PlaylistReading.NotAPlaylist();
            case PlaylistIdOutcome.Unavailable:
                return new PlaylistReading.Unavailable();
        }

        // Ce que le cache sait, même périmé : le joueur n'attend pas Deezer. Rien en cache : la lecture ordinaire.
        return await lists.GetCachedPlaylistAsync(resolution.PlaylistId, Math.Min(maxTracks, MaxTracksCap), ct) is { } cached
            ? new PlaylistReading.Found(await ToContentAsync(cached.Info, cached.Tracks, ct))
            : await ReadResolvedAsync(resolution.PlaylistId, maxTracks, ct);
    }

    public async Task<PlaylistContent?> PeekAsync(long playlistId, string? originReference, int maxTracks, CancellationToken ct)
    {
        ArgumentOutOfRangeException.ThrowIfLessThanOrEqual(maxTracks, 0);
        if (await lists.PeekPlaylistAsync(playlistId, Math.Min(maxTracks, MaxTracksCap), ct) is not { } cached)
            return null;

        var content = ToContent(cached.Info, cached.Tracks);
        return substitutions is null || content.Silent is not { Count: > 0 } silent
            ? content
            : WithReplacements(content, silent, await substitutions.PeekAsync([.. silent.Select(t => t.DeezerTrackId)], ct));
    }

    public Task<bool> RefreshAsync(long deezerPlaylistId, int maxTracks, bool force, CancellationToken ct)
    {
        ArgumentOutOfRangeException.ThrowIfLessThanOrEqual(maxTracks, 0);
        return lists.RefreshPlaylistAsync(deezerPlaylistId, Math.Min(maxTracks, MaxTracksCap), force, ct);
    }

    private async Task<PlaylistReading> ReadResolvedAsync(long playlistId, int maxTracks, CancellationToken ct)
    {
        switch (await lists.GetPlaylistInfoAsync(playlistId, ct))
        {
            case PlaylistInfoLookup.NotFound:
                return new PlaylistReading.NotFound();
            case PlaylistInfoLookup.Found info:
                var limit = Math.Min(maxTracks, MaxTracksCap);
                return await lists.GetPlaylistTracksAsync(playlistId, limit, ct) switch
                {
                    TrackListLookup.NotFound => new PlaylistReading.NotFound(),
                    TrackListLookup.Found found => new PlaylistReading.Found(await ToContentAsync(info.Playlist, found.Tracks, ct)),
                    _ => new PlaylistReading.Unavailable(),
                };
            default:
                return new PlaylistReading.Unavailable();
        }
    }

    public async Task<PlaylistPreviews> GetPreviewUrlsAsync(IReadOnlyCollection<long> deezerTrackIds, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(deezerTrackIds);
        var lookups = await DeezerTrackPreviews.LookupByDeezerIdAsync(previews, deezerTrackIds, ct);
        var urls = lookups.Where(l => l.Value is PreviewLookup.Found).ToDictionary(l => l.Key, l => ((PreviewLookup.Found)l.Value).Url);
        var unavailable = lookups.Where(l => l.Value is PreviewLookup.Unavailable).Select(l => l.Key).ToHashSet();
        return new PlaylistPreviews(urls, unavailable);
    }

    public async Task<PlaylistSearch> SearchTracksAsync(string query, int limit, CancellationToken ct)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(query);
        ArgumentOutOfRangeException.ThrowIfLessThanOrEqual(limit, 0);

        // Le texte cherché reste dans le cache de recherche (mémoire seule, piège 36) : il n'est jamais journalisé ici.
        return await search.SearchAsync(query, limit, ct) is SearchLookup.Found found
            ? new PlaylistSearch.Found([.. found.Tracks
                .Where(t => !string.IsNullOrEmpty(t.PreviewUrl))
                .DistinctBy(t => t.DeezerTrackId)
                .Select(t => new PlaylistSearchHit(t.DeezerTrackId, t.Artist, t.Title, t.PreviewUrl!))])
            : new PlaylistSearch.Unavailable();
    }

    public async Task<PlaylistTrackLookup> GetTrackAsync(long deezerTrackId, CancellationToken ct)
    {
        switch (await tracks.GetTrackAsync(deezerTrackId, ct))
        {
            case TrackMetadataLookup.Found { Track: var t } when !string.IsNullOrEmpty(t.PreviewUrl):
                return new PlaylistTrackLookup.Found(
                    new PlaylistTrack(t.DeezerTrackId, t.Artist, t.Title, TrackTitles.CleanDisplayTitle(t.Title), options.CurrentValue.CoverUrl(t.CoverHash)));
            case TrackMetadataLookup.Found:
            case TrackMetadataLookup.NotFound:
                return new PlaylistTrackLookup.NotPlayable();
            default:
                return new PlaylistTrackLookup.Unavailable();
        }
    }

    public bool IsFallback => true;

    public bool Handles(string input) => true;

    public bool HandlesOrigin(string? originReference) => originReference is null;

    public Task<PlaylistReading> ReadInputAsync(string input, int maxTracks, CancellationToken ct) => ReadAsync(input, maxTracks, ct);

    public Task<PlaylistReading> ReadInputCachedAsync(string input, int maxTracks, CancellationToken ct) => ReadCachedAsync(input, maxTracks, ct);

    public async Task<PlaylistCheck> CheckAsync(long deezerPlaylistId, string? originReference, CancellationToken ct) =>
        await rawLists.GetPlaylistInfoAsync(deezerPlaylistId, ct) switch
        {
            PlaylistInfoLookup.Found found => new PlaylistCheck.Found(found.Playlist.TrackCount, found.Playlist.Checksum),
            PlaylistInfoLookup.NotFound => new PlaylistCheck.NotFound(),
            _ => new PlaylistCheck.Unavailable(),
        };

    public Task ForgetAsync(long deezerPlaylistId, int maxTracks, CancellationToken ct)
    {
        ArgumentOutOfRangeException.ThrowIfLessThanOrEqual(maxTracks, 0);
        return lists.ForgetPlaylistAsync(deezerPlaylistId, Math.Min(maxTracks, MaxTracksCap), ct);
    }

    /// <summary>
    /// La playlist telle que les modes la tirent : seul un titre que la liste donne **sans extrait** est remplacé par sa version jouable (<see cref="ITrackSubstitutions"/>, réglage
    /// ouvert), sans doublon avec un jouable de la liste, et ne compte plus parmi les muets ; ceux qui n'en ont pas sont mis en file pour qu'on en cherche une en arrière-plan.
    /// **L'original passe avant** : un titre que la liste donne avec extrait n'est jamais remplacé, même s'il l'a déjà été (son extrait est revenu : on reprend l'original).
    /// Rien ici n'attend Deezer : seulement la table des remplacements, en base (le ▶ d'une liste en cache reste instantané), et aucune lecture quand rien n'est muet.
    /// </summary>
    private async Task<PlaylistContent> ToContentAsync(DeezerPlaylistInfo info, IReadOnlyList<DeezerTrack> tracks, CancellationToken ct)
    {
        var content = ToContent(info, tracks);
        if (substitutions is null || content.Silent is not { Count: > 0 } silent)
            return content;

        var applied = await substitutions.ApplyAsync([.. silent.Select(t => t.DeezerTrackId)], ct);
        var silentIds = silent.Select(t => t.DeezerTrackId).ToHashSet();
        var unsolved = tracks
            .Where(t => silentIds.Contains(t.DeezerTrackId) && !applied.ContainsKey(t.DeezerTrackId))
            .DistinctBy(t => t.DeezerTrackId)
            .Select(t => new SubstitutionRequest(t.DeezerTrackId, t.Artist, t.Title, t.DurationSeconds, t.Isrc))
            .ToList();
        var pending = unsolved.Count > 0 ? await substitutions.QueueAsync(unsolved, SubstitutionOrigin.DeezerPlaylist, ct, info.PlaylistId) : [];
        return WithReplacements(content with { Pending = pending.Count > 0 ? pending : null }, silent, applied);
    }

    /// <summary>Chaque muet qui a une version jouable quitte les muets ; sa version rejoint les jouables, sauf si elle y est déjà.</summary>
    private static PlaylistContent WithReplacements(PlaylistContent content, IReadOnlyList<PlaylistTrack> silent, IReadOnlyDictionary<long, SubstitutionInfo> applied)
    {
        if (applied.Count == 0)
            return content;

        var present = content.Tracks.Select(t => t.DeezerTrackId).ToHashSet();
        var replacements = silent
            .Where(t => applied.ContainsKey(t.DeezerTrackId))
            .Select(t => applied[t.DeezerTrackId].ToPlaylistTrack())
            .Where(t => present.Add(t.DeezerTrackId))
            .ToList();
        return content with { Tracks = [.. content.Tracks, .. replacements], Silent = [.. silent.Where(t => !applied.ContainsKey(t.DeezerTrackId))] };
    }

    private PlaylistContent ToContent(DeezerPlaylistInfo info, IReadOnlyList<DeezerTrack> tracks)
    {
        var catalogue = options.CurrentValue;
        PlaylistTrack toTrack(DeezerTrack t) => new(t.DeezerTrackId, t.Artist, t.Title, TrackTitles.CleanDisplayTitle(t.Title), catalogue.CoverUrl(t.CoverHash));
        var playable = tracks
            .Where(t => !string.IsNullOrEmpty(t.PreviewUrl))
            .DistinctBy(t => t.DeezerTrackId)
            .Select(toTrack)
            .ToList();
        var playableIds = playable.Select(t => t.DeezerTrackId).ToHashSet();
        // Les muets : annoncés sans extrait, et jamais jouables sous un autre rang de la liste (doublon).
        var silent = tracks
            .Where(t => string.IsNullOrEmpty(t.PreviewUrl) && !playableIds.Contains(t.DeezerTrackId))
            .DistinctBy(t => t.DeezerTrackId)
            .Select(toTrack)
            .ToList();
        return new PlaylistContent(info.PlaylistId, info.Title, info.TrackCount, playable, info.PictureUrl, Checksum: info.Checksum, Silent: silent,
            SilentOriginals: [.. silent.Select(t => t.DeezerTrackId)]);
    }
}
