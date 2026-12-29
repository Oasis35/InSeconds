using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace InSeconds.Deezer;

/// <summary>
/// Client HTTP de l'API Deezer, qui implémente les sept ports. C'est l'état réel chez Deezer : le cache
/// des recherches publiques (<see cref="CachedTrackSearch"/>) est un décorateur, utilisé là où l'état exact
/// n'est pas nécessaire. Les adresses d'extrait ont leur mémoire (<see cref="CachedPreviewProvider"/>, piège 14). Le <see cref="HttpClient"/> arrive configuré (adresse de base,
/// résilience), cf. <see cref="DeezerServiceCollectionExtensions"/>.
/// </summary>
/// <remarks>
/// Deezer renvoie ses erreurs (quota, service occupé, morceau supprimé) en HTTP 200 avec un payload
/// <c>{"error":{"code":…}}</c> : il contourne la résilience HTTP et se désérialiserait en champs vides
/// (piège 16). Le code 800 (« no data ») est une réponse déterminée, tout autre code (4 quota, 700 occupé,
/// ou un code futur) est « indisponible ».
/// </remarks>
public sealed class DeezerClient(HttpClient http, ILogger<DeezerClient> logger, IOptions<DeezerOptions>? options = null)
    : IPreviewProvider, ITrackSearch, ITrackMetadataSource, IAlbumSource, IPreviewAudioSource, IPlaylistImageSource, ITrackListSource, IArtistLookup, ITrackIsrcLookup
{
    private const int NoDataErrorCode = 800;

    /// <summary>Plafond dur de la lecture d'une playlist : au-delà, rien n'est lu, quelle que soit la limite demandée.</summary>
    public const int MaxPlaylistTracks = 1200;

    /// <summary>Morceaux demandés à Deezer par appel (<c>limit</c>, avec <c>index</c> pour la page suivante).</summary>
    public const int PlaylistPageSize = 200;

    /// <summary>Appels au plus pour lire une playlist (<see cref="MaxPlaylistTracks"/> ÷ <see cref="PlaylistPageSize"/>) : le quota de Deezer est partagé.</summary>
    public const int MaxPlaylistPages = MaxPlaylistTracks / PlaylistPageSize;

    /// <summary>Un extrait fait environ 480 Ko (30 s à 128 kbit/s) : au-delà de 3 Mo, ce n'est pas un extrait.</summary>
    private const int MaxPreviewBytes = 3 * 1024 * 1024;

    /// <summary>L'image d'une playlist (250 × 250) pèse quelques dizaines de Ko.</summary>
    private const int MaxImageBytes = 1024 * 1024;

    /// <summary>Les serveurs d'images de Deezer : les seuls dont la page affiche une image de playlist (CSP).</summary>
    private const string ImageHostSuffix = ".dzcdn.net";

    private readonly DeezerOptions _options = options?.Value ?? new DeezerOptions();

    private static readonly JsonSerializerOptions JsonOptions = new() { PropertyNameCaseInsensitive = true };

    public async Task<PreviewLookup> GetPreviewAsync(long deezerTrackId, CancellationToken ct = default)
    {
        var fetched = await FetchTrackAsync(deezerTrackId, ct);
        if (fetched.Outcome == FetchOutcome.Unavailable)
            return new PreviewLookup.Unavailable();

        if (!string.IsNullOrEmpty(fetched.Track?.Preview))
            return new PreviewLookup.Found(fetched.Track.Preview);

        if (fetched.Outcome == FetchOutcome.Ok)
            DeezerLog.NoPreview(logger, deezerTrackId);
        return new PreviewLookup.Missing();
    }

    public async Task<PreviewDownload> DownloadAsync(string previewUrl, CancellationToken ct = default) =>
        await ReadFromCdnAsync(previewUrl, _options.PreviewHostSuffix, MaxPreviewBytes, ct) is { } content ? new PreviewDownload.Downloaded(content) : new PreviewDownload.Unavailable();

    public async Task<byte[]?> DownloadImageAsync(string imageUrl, CancellationToken ct = default) =>
        ImageUrl(imageUrl) is { } url ? await ReadFromCdnAsync(url, ImageHostSuffix, MaxImageBytes, ct) : null;

    /// <summary>Un fichier du CDN de Deezer (extrait, image d'une playlist), en mémoire ; <c>null</c> s'il est refusé, trop gros, vide ou en panne.</summary>
    private async Task<byte[]?> ReadFromCdnAsync(string url, string hostSuffix, int maxBytes, CancellationToken ct)
    {
        // L'adresse vient d'une réponse de Deezer : seul son CDN est joint (pas d'hôte interne, pas de schéma exotique).
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || uri.Scheme is not ("https" or "http")
            || !uri.Host.EndsWith(hostSuffix, StringComparison.OrdinalIgnoreCase))
        {
            DeezerLog.PreviewHostRefused(logger, Uri.TryCreate(url, UriKind.Absolute, out var parsed) ? parsed.Host : "?");
            return null;
        }

        try
        {
            using var response = await http.GetAsync(uri, HttpCompletionOption.ResponseHeadersRead, ct);
            // Une redirection ne contourne pas la liste d'hôtes : l'adresse finale doit rester sur le CDN.
            var finalHost = response.RequestMessage?.RequestUri?.Host ?? uri.Host;
            if (!finalHost.EndsWith(hostSuffix, StringComparison.OrdinalIgnoreCase))
            {
                DeezerLog.PreviewHostRefused(logger, finalHost);
                return null;
            }

            if (!response.IsSuccessStatusCode)
            {
                DeezerLog.PreviewDownloadStatus(logger, (int)response.StatusCode, uri.Host);
                return null;
            }

            if (response.Content.Headers.ContentLength > maxBytes)
            {
                DeezerLog.PreviewTooLarge(logger, maxBytes);
                return null;
            }

            // Lu en mémoire, jamais sur disque ; la lecture s'arrête dès que la limite est dépassée (pas de Content-Length fiable).
            await using var stream = await response.Content.ReadAsStreamAsync(ct);
            using var buffer = new MemoryStream();
            var chunk = new byte[16 * 1024];
            int read;
            while ((read = await stream.ReadAsync(chunk, ct)) > 0)
            {
                if (buffer.Length + read > maxBytes)
                {
                    DeezerLog.PreviewTooLarge(logger, maxBytes);
                    return null;
                }

                buffer.Write(chunk, 0, read);
            }

            return buffer.Length == 0 ? null : buffer.ToArray();
        }
        // Seule l'annulation demandée par l'appelant est relancée (cf. GetAlbumAsync).
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception ex)
        {
            DeezerLog.PreviewDownloadFailed(logger, ex, uri.Host);
            return null;
        }
    }

    public async Task<TrackMetadataLookup> GetTrackAsync(long deezerTrackId, CancellationToken ct = default)
    {
        var fetched = await FetchTrackAsync(deezerTrackId, ct);
        if (fetched.Outcome == FetchOutcome.Unavailable)
            return new TrackMetadataLookup.Unavailable();

        // L'identifiant est celui demandé, pas le champ « id » de la réponse : c'est sur lui que le pool vérifie
        // les doublons, et une réponse sans « id » donnerait 0.
        return fetched.Track is { } track && ToDeezerTrack(track) is { } found
            ? new TrackMetadataLookup.Found(found with { DeezerTrackId = deezerTrackId })
            : new TrackMetadataLookup.NotFound();
    }

    public async Task<TrackMetadataLookup> GetTrackByIsrcAsync(string isrc, CancellationToken ct = default)
    {
        var code = CleanIsrc(isrc);
        if (code is null)
            return new TrackMetadataLookup.NotFound();

        return await GuardedAsync<TrackMetadataLookup>(async () =>
        {
            var response = await http.GetFromJsonAsync<DeezerTrackResponse>($"/track/isrc:{code}", JsonOptions, ct);

            if (response?.Error is { } error)
            {
                DeezerLog.IsrcError(logger, error.Code, error.Message);
                return error.Code == NoDataErrorCode ? new TrackMetadataLookup.NotFound() : new TrackMetadataLookup.Unavailable();
            }

            // Une réponse sans identifiant ne dit rien du morceau : indisponible, jamais « introuvable ».
            if (response is not { Id: > 0 })
            {
                DeezerLog.IsrcRequestFailed(logger, null);
                return new TrackMetadataLookup.Unavailable();
            }

            return ToDeezerTrack(response) is { } found ? new TrackMetadataLookup.Found(found) : new TrackMetadataLookup.NotFound();
        }, new TrackMetadataLookup.Unavailable(), ex => DeezerLog.IsrcRequestFailed(logger, ex), ct);
    }

    public async Task<AlbumLookup> GetAlbumAsync(long albumId, CancellationToken ct = default)
    {
        return await GuardedAsync<AlbumLookup>(async () =>
        {
            var response = await http.GetFromJsonAsync<DeezerAlbumResponse>($"/album/{albumId}", JsonOptions, ct);

            if (response?.Error is { } error)
            {
                DeezerLog.AlbumError(logger, albumId, error.Code, error.Message);
                return error.Code == NoDataErrorCode ? new AlbumLookup.NotFound() : new AlbumLookup.Unavailable();
            }

            // Une réponse sans champ « genres » (corps vide, réponse tronquée) ne dit rien de l'album : indisponible, il sera
            // redemandé. Seule une liste présente, même vide, permet de conclure (et de ne plus le redemander).
            if (response?.Genres is not { } genres)
            {
                DeezerLog.AlbumWithoutGenres(logger, albumId);
                return new AlbumLookup.Unavailable();
            }

            // Un genre sans nom ne dirait rien à l'admin : écarté.
            return new AlbumLookup.Found(genres.Data?
                .Where(g => g.Id > 0 && !string.IsNullOrWhiteSpace(g.Name))
                .Select(g => new DeezerGenre(g.Id, g.Name!.Trim()))
                .ToList() ?? []);
        }, new AlbumLookup.Unavailable(), ex => DeezerLog.AlbumRequestFailed(logger, ex, albumId), ct);
    }

    public async Task<ArtistLookup> GetArtistAsync(long artistId, CancellationToken ct = default)
    {
        return await GuardedAsync<ArtistLookup>(async () =>
        {
            var response = await http.GetFromJsonAsync<DeezerArtistResponse>($"/artist/{artistId}", JsonOptions, ct);

            if (response?.Error is { } error)
            {
                DeezerLog.ArtistError(logger, artistId, error.Code, error.Message);
                return error.Code == NoDataErrorCode ? new ArtistLookup.NotFound() : new ArtistLookup.Unavailable();
            }

            // Une réponse sans « nb_fan » (corps vide, tronqué) ne dit rien de l'artiste : indisponible, il sera redemandé. Seul un nombre présent,
            // zéro compris, permet de conclure.
            if (response?.Fans is not { } fans)
            {
                DeezerLog.ArtistWithoutFans(logger, artistId);
                return new ArtistLookup.Unavailable();
            }

            return new ArtistLookup.Found(artistId, Math.Max(0, fans));
        }, new ArtistLookup.Unavailable(), ex => DeezerLog.ArtistRequestFailed(logger, ex, artistId), ct);
    }

    public async Task<SearchLookup> SearchAsync(string query, int limit, CancellationToken ct = default)
    {
        return await GuardedAsync<SearchLookup>(async () =>
        {
            var response = await http.GetFromJsonAsync<DeezerSearchResponse>(
                $"/search?q={Uri.EscapeDataString(query)}&limit={limit}", JsonOptions, ct);

            if (response?.Error is { } error)
            {
                DeezerLog.SearchError(logger, query.Length, error.Code, error.Message);
                return new SearchLookup.Unavailable();
            }

            // Un résultat sans identifiant ne pourrait pas être ajouté au pool : écarté.
            return new SearchLookup.Found(response?.Data?
                .Where(t => t.Id > 0)
                .Select(ToDeezerTrack)
                .OfType<DeezerTrack>()
                .ToList() ?? []);
        }, new SearchLookup.Unavailable(), ex => DeezerLog.SearchRequestFailed(logger, ex, query.Length), ct);
    }

    public async Task<TrackListLookup> GetPlaylistTracksAsync(long playlistId, int limit, CancellationToken ct = default)
    {
        // Garde-fou : une playlist de 10 000 morceaux n'est lue que jusqu'à MaxPlaylistTracks, au plus MaxPlaylistPages appels, jamais
        // plus, quelle que soit la limite demandée par l'appelant.
        var wanted = Math.Clamp(limit, 1, MaxPlaylistTracks);
        var tracks = new List<DeezerTrack>();

        // Borné sur l'index (lignes brutes de Deezer), jamais sur les morceaux gardés : des lignes inexploitables ne doivent pas donner une limite nulle ou négative.
        for (var page = 0; page < MaxPlaylistPages && page * PlaylistPageSize < wanted; page++)
        {
            var index = page * PlaylistPageSize;
            var size = Math.Min(PlaylistPageSize, wanted - index);
            var (lookup, rawCount) = await GetTrackListPageAsync($"/playlist/{playlistId}/tracks?limit={size}&index={index}", playlistId, ct);

            // Une page en échec rend la lecture indisponible (ou la liste absente, pour la première) : jamais une liste partielle, qui
            // fausserait le tirage vers le début de la playlist (piège 16).
            if (lookup is not TrackListLookup.Found found)
                return lookup;

            tracks.AddRange(found.Tracks);

            // Page courte : c'est la fin de la playlist.
            if (rawCount < size)
                break;
        }

        return new TrackListLookup.Found(tracks);
    }

    public async Task<PlaylistInfoLookup> GetPlaylistInfoAsync(long playlistId, CancellationToken ct = default)
    {
        return await GuardedAsync<PlaylistInfoLookup>(async () =>
        {
            var response = await http.GetFromJsonAsync<DeezerPlaylistResponse>($"/playlist/{playlistId}", JsonOptions, ct);

            if (response?.Error is { } error)
            {
                DeezerLog.TrackListError(logger, playlistId, error.Code, error.Message);
                return error.Code == NoDataErrorCode ? new PlaylistInfoLookup.NotFound() : new PlaylistInfoLookup.Unavailable();
            }

            // Une réponse sans titre ne dit rien de la playlist : indisponible, comme pour une liste de morceaux sans « data ».
            if (response is not { Id: > 0, Title: { Length: > 0 } title })
            {
                DeezerLog.TrackListRequestFailed(logger, null, playlistId);
                return new PlaylistInfoLookup.Unavailable();
            }

            return new PlaylistInfoLookup.Found(new DeezerPlaylistInfo(response.Id, title, Math.Max(0, response.TrackCount), ImageUrl(response.PictureMedium), CleanChecksum(response.Checksum)));
        }, new PlaylistInfoLookup.Unavailable(), ex => DeezerLog.TrackListRequestFailed(logger, ex, playlistId), ct);
    }

    public Task<TrackListLookup> GetChartTracksAsync(int limit, CancellationToken ct = default) =>
        GetTrackListAsync($"/chart/0/tracks?limit={limit}", 0, ct);

    private async Task<TrackListLookup> GetTrackListAsync(string path, long listId, CancellationToken ct) =>
        (await GetTrackListPageAsync(path, listId, ct)).Lookup;

    /// <summary>Une page de morceaux, avec le nombre de lignes brutes de Deezer (avant d'écarter les inexploitables) : une page courte marque la fin.</summary>
    private async Task<(TrackListLookup Lookup, int RawCount)> GetTrackListPageAsync(string path, long listId, CancellationToken ct)
    {
        return await GuardedAsync<(TrackListLookup Lookup, int RawCount)>(async () =>
        {
            var response = await http.GetFromJsonAsync<DeezerSearchResponse>(path, JsonOptions, ct);

            if (response?.Error is { } error)
            {
                DeezerLog.TrackListError(logger, listId, error.Code, error.Message);
                return (error.Code == NoDataErrorCode ? new TrackListLookup.NotFound() : new TrackListLookup.Unavailable(), 0);
            }

            // Une réponse sans champ « data » (corps vide, tronqué) ne dit rien de la liste : indisponible. Seule une liste présente,
            // même vide, permet de conclure. Un morceau sans identifiant, sans titre ou sans artiste est écarté.
            if (response?.Data is not { } data)
            {
                DeezerLog.TrackListRequestFailed(logger, null, listId);
                return (new TrackListLookup.Unavailable(), 0);
            }

            return (new TrackListLookup.Found(data.Where(t => t.Id > 0).Select(ToDeezerTrack).OfType<DeezerTrack>().ToList()), data.Count);
        }, (new TrackListLookup.Unavailable(), 0), ex => DeezerLog.TrackListRequestFailed(logger, ex, listId), ct);
    }

    private async Task<TrackFetch> FetchTrackAsync(long deezerTrackId, CancellationToken ct)
    {
        return await GuardedAsync<TrackFetch>(async () =>
        {
            var response = await http.GetFromJsonAsync<DeezerTrackResponse>($"/track/{deezerTrackId}", JsonOptions, ct);

            if (response?.Error is { } error)
            {
                DeezerLog.TrackError(logger, deezerTrackId, error.Code, error.Message);
                return error.Code == NoDataErrorCode
                    ? new TrackFetch(FetchOutcome.NoData, null)
                    : new TrackFetch(FetchOutcome.Unavailable, null);
            }

            return new TrackFetch(FetchOutcome.Ok, response);
        }, new TrackFetch(FetchOutcome.Unavailable, null), ex => DeezerLog.TrackRequestFailed(logger, ex, deezerTrackId), ct);
    }

    /// <summary>
    /// Un appel à Deezer dont aucun échec ne sort : « indisponible » (piège 16), sauf l'annulation demandée par l'appelant, relancée (piège 13 : le
    /// délai d'attente interne d'un <c>HttpClient</c> lève aussi une <see cref="OperationCanceledException"/>, qui est un échec de Deezer comme un
    /// autre). Le budget d'appels épuisé répond « indisponible » sans journal par appel : le 1228 le dit une fois toutes les 10 s. Tout autre échec
    /// est journalisé par <paramref name="logFailure"/> (jamais le texte d'une recherche ni une adresse signée, pièges 36 et 50).
    /// </summary>
    internal static async Task<T> GuardedAsync<T>(Func<Task<T>> call, T unavailable, Action<Exception> logFailure, CancellationToken ct)
    {
        try
        {
            return await call();
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            throw;
        }
        catch (DeezerBudgetExhaustedException)
        {
            return unavailable;
        }
        catch (Exception ex)
        {
            logFailure(ex);
            return unavailable;
        }
    }

    /// <summary>Un ISRC : 12 lettres et chiffres, mis en majuscules ; tout autre texte n'en est pas un (rien n'est envoyé à Deezer, rien n'est gardé).</summary>
    internal static string? CleanIsrc(string? isrc)
    {
        var code = isrc?.Trim().ToUpperInvariant();
        return code is { Length: 12 } && code.All(char.IsAsciiLetterOrDigit) ? code : null;
    }

    /// <summary>L'empreinte de la playlist : le texte que Deezer donne, borné (jamais gardé si trop long ou vide : une empreinte est un hachage court).</summary>
    internal static string? CleanChecksum(string? checksum) =>
        string.IsNullOrWhiteSpace(checksum) || checksum.Length > 64 ? null : checksum.Trim();

    /// <summary>
    /// L'adresse d'une image de playlist, si elle est celle d'un serveur d'images de Deezer (https, <c>*.dzcdn.net</c>, 300 caractères au plus) : c'est la
    /// seule que la page a le droit d'afficher (CSP). Sinon <c>null</c> : une playlist sans image s'affiche sans.
    /// </summary>
    internal static string? ImageUrl(string? url) =>
        url is { Length: > 0 and <= 300 } && Uri.TryCreate(url, UriKind.Absolute, out var uri) && uri.Scheme == Uri.UriSchemeHttps
        && uri.Host.EndsWith(ImageHostSuffix, StringComparison.OrdinalIgnoreCase) ? uri.AbsoluteUri : null;

    /// <summary>Un morceau sans titre ou sans artiste (ou aux noms blancs) est inexploitable : comme s'il n'existait pas.</summary>
    private static DeezerTrack? ToDeezerTrack(DeezerTrackResponse track) =>
        track is { Title: { } title, Artist.Name: { } artist } && !string.IsNullOrWhiteSpace(title) && !string.IsNullOrWhiteSpace(artist)
            ? new DeezerTrack(track.Id, track.Artist.Name, track.Title, track.Preview, ExtractCoverHash(track.Album?.CoverMedium), ExtractReleaseYear(track.ReleaseDate), track.Rank, track.Album is { Id: > 0 } album ? album.Id : null, track.Artist.Id > 0 ? track.Artist.Id : null, track.Duration is > 0 ? track.Duration : null, CleanIsrc(track.Isrc))
            : null;

    // Année du champ Deezer « release_date » (« yyyy-MM-dd »), vide s'il est absent ou d'un autre format.
    private static int? ExtractReleaseYear(string? releaseDate)
    {
        if (string.IsNullOrEmpty(releaseDate))
            return null;

        var yearPart = releaseDate.Length >= 4 ? releaseDate[..4] : releaseDate;
        // Deezer met « 0000-00-00 » quand la date est inconnue : une année avant 1 n'en est pas une.
        return int.TryParse(yearPart, out var year) && year >= 1 ? year : null;
    }

    // Extrait le hash de « https://cdn-images.dzcdn.net/images/cover/{hash}/250x250-000000-80-0-0.jpg ».
    private static string? ExtractCoverHash(string? coverUrl)
    {
        if (coverUrl is null)
            return null;

        const string marker = "/images/cover/";
        var start = coverUrl.IndexOf(marker, StringComparison.Ordinal);
        if (start < 0)
            return null;

        start += marker.Length;
        var end = coverUrl.IndexOf('/', start);
        return end > start ? coverUrl[start..end] : null;
    }

    private enum FetchOutcome
    {
        Ok,
        NoData,
        Unavailable,
    }

    private sealed record TrackFetch(FetchOutcome Outcome, DeezerTrackResponse? Track);

    private sealed class DeezerTrackResponse
    {
        [JsonPropertyName("id")]
        public long Id { get; set; }

        [JsonPropertyName("title")]
        public string? Title { get; set; }

        [JsonPropertyName("preview")]
        public string? Preview { get; set; }

        [JsonPropertyName("rank")]
        public int? Rank { get; set; }

        [JsonPropertyName("duration")]
        public int? Duration { get; set; }

        [JsonPropertyName("isrc")]
        public string? Isrc { get; set; }

        [JsonPropertyName("artist")]
        public DeezerArtist? Artist { get; set; }

        [JsonPropertyName("album")]
        public DeezerAlbum? Album { get; set; }

        [JsonPropertyName("release_date")]
        public string? ReleaseDate { get; set; }

        [JsonPropertyName("error")]
        public DeezerError? Error { get; set; }
    }

    private sealed class DeezerSearchResponse
    {
        [JsonPropertyName("data")]
        public List<DeezerTrackResponse>? Data { get; set; }

        [JsonPropertyName("error")]
        public DeezerError? Error { get; set; }
    }

    private sealed class DeezerPlaylistResponse
    {
        [JsonPropertyName("id")]
        public long Id { get; set; }

        [JsonPropertyName("title")]
        public string? Title { get; set; }

        [JsonPropertyName("nb_tracks")]
        public int TrackCount { get; set; }

        [JsonPropertyName("picture_medium")]
        public string? PictureMedium { get; set; }

        [JsonPropertyName("checksum")]
        public string? Checksum { get; set; }

        [JsonPropertyName("error")]
        public DeezerError? Error { get; set; }
    }

    private sealed class DeezerError
    {
        [JsonPropertyName("code")]
        public int Code { get; set; }

        [JsonPropertyName("message")]
        public string? Message { get; set; }
    }

    private sealed class DeezerArtistResponse
    {
        [JsonPropertyName("nb_fan")]
        public int? Fans { get; set; }

        [JsonPropertyName("error")]
        public DeezerError? Error { get; set; }
    }

    private sealed class DeezerArtist
    {
        [JsonPropertyName("id")]
        public long Id { get; set; }

        [JsonPropertyName("name")]
        public string? Name { get; set; }
    }

    private sealed class DeezerAlbumResponse
    {
        [JsonPropertyName("genres")]
        public DeezerGenres? Genres { get; set; }

        [JsonPropertyName("error")]
        public DeezerError? Error { get; set; }
    }

    private sealed class DeezerGenres
    {
        [JsonPropertyName("data")]
        public List<DeezerGenreResponse>? Data { get; set; }
    }

    private sealed class DeezerGenreResponse
    {
        [JsonPropertyName("id")]
        public long Id { get; set; }

        [JsonPropertyName("name")]
        public string? Name { get; set; }
    }

    private sealed class DeezerAlbum
    {
        [JsonPropertyName("id")]
        public long Id { get; set; }

        [JsonPropertyName("cover_medium")]
        public string? CoverMedium { get; set; }
    }
}
