using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Deezer;
using Microsoft.Extensions.Options;

namespace InSeconds.Api.Modules.Catalogue.Persistence.Spotify;

/// <summary>
/// Lit une playlist Spotify publique (<see cref="ISpotifyPlaylists"/>) et en bâtit une playlist **Deezer** : chaque morceau est cherché chez Deezer
/// (<see cref="DeezerMatching"/>), seuls ceux qui y existent avec un extrait sont jouables. Spotify ne sert qu'à lister des noms : le son et les pochettes restent ceux de
/// Deezer (piège 47). Les recherches sont espacées par lots (<see cref="RefreshOptions"/> : le quota de Deezer est partagé, ~50 requêtes / 5 s) et gardées par
/// <see cref="CachedTrackSearch"/> : un nouveau tirage ne les refait pas. Un morceau sur lequel Deezer n'a pas répondu n'est pas « perdu » : si la panne touche trop de
/// recherches, toute la lecture est <see cref="PlaylistReading.Unavailable"/> plutôt qu'une playlist amputée à tort (piège 16).
/// </summary>
public sealed class SpotifyPlaylistSource(
    ISpotifyPlaylists spotify, CachedTrackSearch search, IOptionsMonitor<CatalogueOptions> catalogue, IOptionsMonitor<RefreshOptions> refresh, TimeProvider time,
    ConvertedPlaylistCache? converted = null,
    // Facultatif pour les constructions à la main des tests (sans remplacement) ; le conteneur le fournit toujours (CatalogueModule).
    ITrackSubstitutions? substitutions = null,
    DeezerRequestBudget? budget = null,
    TimeSpan? gateWait = null,
    ConversionProgressTracker? progress = null) : IPlaylistSourceAdapter
{
    /// <summary>Au-delà de cette part de recherches sans réponse de Deezer, la conversion n'est pas fiable : on réessaiera plus tard.</summary>
    private const double MaxUnavailableShare = 0.2;

    private const int ResultsPerSearch = 5;

    /// <summary>
    /// Conversions menées en même temps dans le processus : une conversion de 100 morceaux prend sa part du quota Deezer, partagé avec le jeu
    /// (<see cref="DeezerRequestBudget.WaitBulkTurnAsync"/>), pendant ~30 s. Les suivantes attendent leur tour (l'attente suit l'annulation de la requête) : menées à deux,
    /// elles finiraient toutes les deux plus tard.
    /// </summary>
    public const int MaxConcurrentConversions = 1;

    /// <summary>
    /// L'attente d'une place au plus : au-delà, « réessaie » (<see cref="PlaylistReading.SpotifyUnavailable"/>) plutôt qu'une requête qui dépasse le délai de Cloudflare (~100 s).
    /// </summary>
    private static readonly TimeSpan DefaultGateWait = TimeSpan.FromSeconds(45);

    private static readonly SemaphoreSlim ConversionGate = new(MaxConcurrentConversions, MaxConcurrentConversions);

    public bool IsFallback => false;

    public bool Handles(string input) => SpotifyPlaylistLink.LooksLikeSpotify(input);

    public bool HandlesOrigin(string? originReference) => originReference is not null && SpotifyPlaylistLink.TryGetId(originReference) is not null;

    public async Task<PlaylistReading> ReadInputAsync(string input, int maxTracks, CancellationToken ct) =>
        SpotifyPlaylistLink.TryGetId(input) is { } id ? await ReadAsync(id, maxTracks, ct) : new PlaylistReading.NotAPlaylist();

    /// <summary>
    /// L'état d'aujourd'hui de la playlist par **une seule lecture de page** (jamais les recherches chez Deezer de la conversion) : le nombre de morceaux lus (100 au plus : l'embed
    /// ne rend rien au-delà) et une empreinte de leurs artistes et titres, qui change quand un morceau est ajouté, retiré ou remplacé. Une page illisible ne conclut rien (piège 16).
    /// </summary>
    public async Task<PlaylistCheck> CheckAsync(long playlistId, string? originReference, CancellationToken ct)
    {
        if (originReference is null || SpotifyPlaylistLink.TryGetId(originReference) is not { } id)
            return new PlaylistCheck.Unavailable();
        return await spotify.ReadFreshAsync(id, ct) switch
        {
            SpotifyLookup.Found found => new PlaylistCheck.Found(found.Playlist.Tracks.Count, Fingerprint(found.Playlist)),
            SpotifyLookup.NotFound => new PlaylistCheck.NotFound(),
            _ => new PlaylistCheck.Unavailable(),
        };
    }

    /// <summary>Une empreinte de 32 caractères des morceaux de la liste, dans l'ordre (jamais gardée avec le texte de Spotify : seul le haché l'est).</summary>
    public static string Fingerprint(SpotifyPlaylist playlist)
    {
        var text = string.Join('\n', playlist.Tracks.Select(t => t.Artist.Trim().ToLowerInvariant() + '\t' + t.Title.Trim().ToLowerInvariant()));
        return Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(text)))[..32].ToLowerInvariant();
    }

    public async Task<PlaylistReading> ReadAsync(string spotifyId, int maxTracks, CancellationToken ct)
    {
        switch (await spotify.ReadAsync(spotifyId, ct))
        {
            case SpotifyLookup.NotFound:
                return new PlaylistReading.NotFound();
            case SpotifyLookup.Found found:
                return await WithSubstitutionsAsync(await ConvertAsync(found.Playlist, Math.Min(maxTracks, SpotifyEmbedClient.EmbedLimit), ct), ct);
            case SpotifyLookup.Unavailable:
                return new PlaylistReading.SpotifyUnavailable();
            default:
                throw new InvalidOperationException("Résultat de lecture Spotify inconnu.");
        }
    }

    /// <summary>
    /// Une conversion déjà faite pour la même page (même empreinte des morceaux) est rendue telle quelle, sans une recherche chez Deezer ; sinon la liste est convertie, puis gardée
    /// à la place de la précédente. L'attente d'une place (<see cref="ConversionGate"/>) ne vaut que pour une vraie conversion.
    /// </summary>
    private async Task<PlaylistReading> ConvertAsync(SpotifyPlaylist playlist, int maxTracks, CancellationToken ct)
    {
        var fingerprint = Fingerprint(playlist);
        if (converted is not null && await converted.GetAsync(playlist.Id, maxTracks, ct) is { } hit && hit.Fingerprint == fingerprint)
            return new PlaylistReading.Found(hit.Content);

        if (!await ConversionGate.WaitAsync(gateWait ?? DefaultGateWait, ct))
            return new PlaylistReading.SpotifyUnavailable();
        try
        {
            // La même playlist a pu être convertie pendant l'attente : rien à refaire.
            if (converted is not null && await converted.GetAsync(playlist.Id, maxTracks, ct) is { } done2 && done2.Fingerprint == fingerprint)
                return new PlaylistReading.Found(done2.Content);

            var (reading, complete) = await ConvertGatedAsync(playlist, maxTracks, ct);
            if (converted is not null && complete && reading is PlaylistReading.Found done)
                await converted.SetAsync(playlist.Id, maxTracks, new ConvertedPlaylistCache.Entry(fingerprint, done.Playlist), ct);
            return reading;
        }
        finally
        {
            progress?.Done(SpotifyPlaylistLink.CanonicalLink(playlist.Id));
            ConversionGate.Release();
        }
    }

    public async Task<PlaylistReading> ReadInputCachedAsync(string input, int maxTracks, CancellationToken ct) =>
        SpotifyPlaylistLink.TryGetId(input) is { } id ? await ReadCachedAsync(id, maxTracks, ct) : new PlaylistReading.NotAPlaylist();

    /// <summary>
    /// La dernière conversion connue, **même périmée**, sans appeler ni Spotify ni Deezer : le ▶ d'une playlist déjà lue part tout de suite ; la vérification en file la remet à jour
    /// à côté quand la page a changé. Sans rien de gardé, la lecture ordinaire.
    /// </summary>
    public async Task<PlaylistReading> ReadCachedAsync(string spotifyId, int maxTracks, CancellationToken ct)
    {
        if (converted is not null && await converted.GetStaleAsync(spotifyId, Math.Min(maxTracks, SpotifyEmbedClient.EmbedLimit), ct) is { } hit)
            return await WithSubstitutionsAsync(new PlaylistReading.Found(hit.Content), ct);
        return await ReadAsync(spotifyId, maxTracks, ct);
    }

    /// <summary>La dernière conversion connue, même périmée, avec ses remplacements **lus sans toucher leur date** : aucune page lue, aucune recherche, aucune conversion.</summary>
    public async Task<PlaylistContent?> PeekAsync(long playlistId, string? originReference, int maxTracks, CancellationToken ct)
    {
        if (converted is null || originReference is null || SpotifyPlaylistLink.TryGetId(originReference) is not { } id)
            return null;
        if (await converted.GetStaleAsync(id, Math.Min(maxTracks, SpotifyEmbedClient.EmbedLimit), ct) is not { } hit)
            return null;
        return substitutions is null ? hit.Content : await PlaylistSubstitutions.PeekAsync(hit.Content, substitutions, ct);
    }

    /// <summary>
    /// Les remplacements d'extraits appliqués **après** le cache de la conversion, qui n'est jamais réécrit : ce qui est gardé reste la conversion brute, un remplacement refusé joue
    /// donc tout de suite.
    /// </summary>
    private async Task<PlaylistReading> WithSubstitutionsAsync(PlaylistReading reading, CancellationToken ct) =>
        substitutions is not null && reading is PlaylistReading.Found found ? new PlaylistReading.Found(await PlaylistSubstitutions.ApplyAsync(found.Playlist, substitutions, ct)) : reading;

    /// <summary>La conversion, et si elle est **complète** : aucune recherche chez Deezer sans réponse (piège 16). Une conversion partielle se rend mais ne se garde pas.</summary>
    private async Task<(PlaylistReading Reading, bool Complete)> ConvertGatedAsync(SpotifyPlaylist playlist, int maxTracks, CancellationToken ct)
    {
        var wanted = playlist.Tracks.Take(maxTracks).ToList();
        var settings = refresh.CurrentValue;
        var batchSize = Math.Max(1, settings.BatchSize);
        var matched = new List<DeezerTrack?>();
        var lost = new List<LostTrack>();
        var unavailable = 0;
        var reference = SpotifyPlaylistLink.CanonicalLink(playlist.Id);
        progress?.Report(reference, 0, wanted.Count);
        for (var start = 0; start < wanted.Count; start += batchSize)
        {
            if (start > 0 && settings.BatchDelay > TimeSpan.Zero)
                await Task.Delay(settings.BatchDelay, time, ct);

            var group = wanted.Skip(start).Take(batchSize).ToList();
            var batch = await Task.WhenAll(group.Select(track => SearchOneAsync(track, ct)));
            for (var i = 0; i < batch.Length; i++)
            {
                var (track, failed) = batch[i];
                matched.Add(track);
                if (failed)
                    unavailable++;
                else if (track is null)
                    lost.Add(new LostTrack(group[i].Artist, group[i].Title));
            }

            progress?.Report(reference, matched.Count, wanted.Count);
        }

        if (wanted.Count > 0 && unavailable > wanted.Count * MaxUnavailableShare)
            return (new PlaylistReading.Unavailable(), false);

        var cover = catalogue.CurrentValue;
        var playable = matched
            .OfType<DeezerTrack>()
            .DistinctBy(t => t.DeezerTrackId)
            .Select(t => new PlaylistTrack(t.DeezerTrackId, t.Artist, t.Title, TrackTitles.CleanDisplayTitle(t.Title), cover.CoverUrl(t.CoverHash)))
            .ToList();
        // L'image de la playlist : son adresse seulement (serveur d'images de Spotify, jamais l'image), montrée en petit comme celle d'une playlist Deezer.
        return (new PlaylistReading.Found(new PlaylistContent(
            SpotifyPlaylistLink.StableId(playlist.Id), playlist.Title, wanted.Count, playable, CoverUrl: playlist.CoverUrl, Origin: new PlaylistOrigin(SpotifyPlaylistLink.CanonicalLink(playlist.Id)), SourceTracks: wanted.Count, LostTracks: lost, Partial: unavailable > 0)), unavailable == 0);
    }

    private async Task<(DeezerTrack? Track, bool Failed)> SearchOneAsync(SpotifyTrack wanted, CancellationToken ct)
    {
        var source = new SourceTrack(wanted.Artist, wanted.Title);
        // Le tour se prend avant un vrai appel seulement (rien pour une réponse en mémoire) : une conversion laisse au jeu sa part du quota Deezer (piège 16).
        var lookup = await search.SearchAsync(DeezerMatching.Query(source), ResultsPerSearch, budget is null ? null : budget.WaitBulkTurnAsync, ct);
        return lookup switch
        {
            SearchLookup.Found found => (DeezerMatching.Pick(source, found.Tracks), false),
            _ => (null, true),
        };
    }
}
