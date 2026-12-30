using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Deezer;
using Microsoft.Extensions.Options;

namespace InSeconds.Api.Modules.Catalogue.Persistence.Conversion;

/// <summary>
/// Bâtit une playlist **Deezer** d'une playlist lue chez un autre service (<see cref="IConvertedService"/>) : chaque morceau est cherché chez Deezer
/// (<see cref="DeezerMatching"/>), seuls ceux qui y existent avec un extrait sont jouables. L'autre service ne sert qu'à lister des noms : le son et les pochettes restent ceux de
/// Deezer (piège 47). Les recherches sont espacées par lots (<see cref="RefreshOptions"/> : le quota de Deezer est partagé, ~50 requêtes / 5 s) et gardées par
/// <see cref="CachedTrackSearch"/> : un nouveau tirage ne les refait pas. Un morceau sur lequel Deezer n'a pas répondu n'est pas « perdu » : si la panne touche trop de
/// recherches, toute la lecture est <see cref="PlaylistReading.Unavailable"/> plutôt qu'une playlist amputée à tort (piège 16).
/// </summary>
public sealed class PlaylistConverter(
    CachedTrackSearch search, IOptionsMonitor<CatalogueOptions> catalogue, IOptionsMonitor<RefreshOptions> refresh, TimeProvider time,
    ConvertedPlaylistCache? converted = null,
    // Facultatif pour les constructions à la main des tests (sans remplacement) ; le conteneur le fournit toujours (CatalogueModule).
    ITrackSubstitutions? substitutions = null,
    DeezerRequestBudget? budget = null,
    ConversionProgressTracker? progress = null)
{
    /// <summary>Au-delà de cette part de recherches sans réponse de Deezer, la conversion n'est pas fiable : on réessaiera plus tard.</summary>
    private const double MaxUnavailableShare = 0.2;

    private const int ResultsPerSearch = 5;

    /// <summary>
    /// Conversions menées en même temps dans le processus, **tous services confondus** : une conversion prend sa part du quota Deezer, partagé avec le jeu
    /// (<see cref="DeezerRequestBudget.WaitBulkTurnAsync"/>), pendant ~30 s pour 100 morceaux. Les suivantes attendent leur tour (l'attente suit l'annulation de la requête) :
    /// menées à deux, elles finiraient toutes les deux plus tard.
    /// </summary>
    public const int MaxConcurrentConversions = 1;

    /// <summary>
    /// L'attente d'une place au plus dans une requête : au-delà, « réessaie » (<see cref="PlaylistReading.SourceUnavailable"/>) plutôt qu'une requête qui dépasse le délai de
    /// Cloudflare (~100 s).
    /// </summary>
    public static readonly TimeSpan RequestGateWait = TimeSpan.FromSeconds(45);

    /// <summary>
    /// La même attente en file, où personne ne tient une requête ouverte : la conversion de 300 morceaux qui tient la place dure jusqu'à 4 min au staging. Les trois essais
    /// d'<c>ImportPlaylistHandler</c> et la conversion elle-même tiennent dans le délai d'un message (10 min).
    /// </summary>
    public static readonly TimeSpan QueueGateWait = TimeSpan.FromMinutes(2);

    private static readonly SemaphoreSlim ConversionGate = new(MaxConcurrentConversions, MaxConcurrentConversions);

    /// <summary>Une empreinte de 32 caractères des morceaux de la liste, dans l'ordre (jamais gardée avec le texte du service : seul le haché l'est).</summary>
    public static string Fingerprint(SourcePlaylist playlist)
    {
        var text = string.Join('\n', playlist.Tracks.Select(t => t.Artist.Trim().ToLowerInvariant() + '\t' + t.Title.Trim().ToLowerInvariant()));
        return Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(text)))[..32].ToLowerInvariant();
    }

    /// <summary>
    /// La playlist en morceaux Deezer. Une conversion déjà faite pour la même page (même empreinte des morceaux) est rendue telle quelle, sans une recherche chez Deezer ; sinon la
    /// liste est convertie, puis gardée à la place de la précédente. L'attente d'une place (<paramref name="gateWait"/> au plus) ne vaut que pour une vraie conversion.
    /// </summary>
    /// <remarks>
    /// Les remplacements d'extraits sont appliqués **après** le cache de la conversion, qui n'est jamais réécrit : ce qui est gardé reste la conversion brute, un remplacement refusé
    /// joue donc tout de suite.
    /// </remarks>
    public async Task<PlaylistReading> ConvertAsync(IConvertedService service, SourcePlaylist playlist, int maxTracks, TimeSpan gateWait, CancellationToken ct)
    {
        var reading = await ConvertRawAsync(service, playlist, maxTracks, gateWait, ct);
        return reading is PlaylistReading.Found found ? new PlaylistReading.Found(await WithSubstitutionsAsync(found.Playlist, ct)) : reading;
    }

    /// <summary>La dernière conversion gardée, **même périmée**, remplacements appliqués ; <c>null</c> : rien de gardé.</summary>
    public async Task<PlaylistContent?> KeptAsync(IConvertedService service, string id, int maxTracks, CancellationToken ct) =>
        converted is not null && await converted.GetStaleAsync(service.Service, id, maxTracks, ct) is { } hit ? await WithSubstitutionsAsync(hit.Content, ct) : null;

    /// <summary>Comme <see cref="KeptAsync"/>, sans rien écrire (la date de lecture des remplacements ne bouge pas).</summary>
    public async Task<PlaylistContent?> PeekAsync(IConvertedService service, string id, int maxTracks, CancellationToken ct)
    {
        if (converted is null || await converted.GetStaleAsync(service.Service, id, maxTracks, ct) is not { } hit)
            return null;
        return substitutions is null ? hit.Content : await PlaylistSubstitutions.PeekAsync(hit.Content, substitutions, ct);
    }

    private async Task<PlaylistContent> WithSubstitutionsAsync(PlaylistContent content, CancellationToken ct) =>
        substitutions is null ? content : await PlaylistSubstitutions.ApplyAsync(content, substitutions, ct);

    private async Task<PlaylistReading> ConvertRawAsync(IConvertedService service, SourcePlaylist playlist, int maxTracks, TimeSpan gateWait, CancellationToken ct)
    {
        var fingerprint = Fingerprint(playlist);
        if (await KeptForAsync(service, playlist.Id, maxTracks, fingerprint, ct) is { } hit)
            return new PlaylistReading.Found(hit);

        if (!await ConversionGate.WaitAsync(gateWait, ct))
            return new PlaylistReading.SourceUnavailable(service.Service);
        try
        {
            // La même playlist a pu être convertie pendant l'attente : rien à refaire.
            if (await KeptForAsync(service, playlist.Id, maxTracks, fingerprint, ct) is { } done)
                return new PlaylistReading.Found(done);

            var (reading, complete) = await ConvertGatedAsync(service, playlist, maxTracks, ct);
            if (converted is not null && complete && reading is PlaylistReading.Found found)
                await converted.SetAsync(service.Service, playlist.Id, maxTracks, new ConvertedPlaylistCache.Entry(fingerprint, found.Playlist), ct);
            return reading;
        }
        finally
        {
            progress?.Done(service.CanonicalLink(playlist.Id));
            ConversionGate.Release();
        }
    }

    private async Task<PlaylistContent?> KeptForAsync(IConvertedService service, string id, int maxTracks, string fingerprint, CancellationToken ct) =>
        converted is not null && await converted.GetAsync(service.Service, id, maxTracks, ct) is { } entry && entry.Fingerprint == fingerprint ? entry.Content : null;

    /// <summary>La conversion, et si elle est **complète** : aucune recherche chez Deezer sans réponse (piège 16). Une conversion partielle se rend mais ne se garde pas.</summary>
    private async Task<(PlaylistReading Reading, bool Complete)> ConvertGatedAsync(IConvertedService service, SourcePlaylist playlist, int maxTracks, CancellationToken ct)
    {
        var wanted = playlist.Tracks.Take(maxTracks).ToList();
        var settings = refresh.CurrentValue;
        var batchSize = Math.Max(1, settings.BatchSize);
        var matched = new List<DeezerTrack?>();
        var lost = new List<LostTrack>();
        var unavailable = 0;
        var reference = service.CanonicalLink(playlist.Id);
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
        // L'image de la playlist : son adresse seulement (serveur d'images du service, jamais l'image), montrée en petit comme celle d'une playlist Deezer.
        return (new PlaylistReading.Found(new PlaylistContent(
            service.StableId(playlist.Id), playlist.Title, wanted.Count, playable, CoverUrl: playlist.CoverUrl, Origin: new PlaylistOrigin(reference), SourceTracks: wanted.Count, LostTracks: lost,
            Partial: unavailable > 0)), unavailable == 0);
    }

    private async Task<(DeezerTrack? Track, bool Failed)> SearchOneAsync(SourceTrack wanted, CancellationToken ct)
    {
        // Le tour se prend avant un vrai appel seulement (rien pour une réponse en mémoire) : une conversion laisse au jeu sa part du quota Deezer (piège 16).
        var lookup = await search.SearchAsync(DeezerMatching.Query(wanted), ResultsPerSearch, budget is null ? null : budget.WaitBulkTurnAsync, ct);
        return lookup switch
        {
            SearchLookup.Found found => (DeezerMatching.Pick(wanted, found.Tracks), false),
            _ => (null, true),
        };
    }
}
