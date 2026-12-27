using System.Net;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Caching.Memory;
using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Deezer;
using Microsoft.Extensions.Options;
using InSeconds.Api.Infrastructure.Settings;

namespace InSeconds.Api.Modules.Catalogue.Persistence.Spotify;

/// <summary>Un morceau d'une playlist Spotify : seulement ce qui sert à le chercher chez Deezer.</summary>
public sealed record SpotifyTrack(string Artist, string Title);

/// <summary>Une playlist lue sur la page publique d'intégration de Spotify : son titre, ses premiers morceaux (100 au plus) et l'adresse de son image (<c>i.scdn.co</c> ou <c>*.spotifycdn.com</c>, jamais l'image).</summary>
public sealed record SpotifyPlaylist(string Id, string Title, IReadOnlyList<SpotifyTrack> Tracks, string? CoverUrl = null);

/// <summary>Le résultat de la lecture d'une playlist Spotify : trouvée, introuvable (ou privée), ou pas de réponse exploitable.</summary>
public closed record SpotifyLookup
{
    public sealed record Found(SpotifyPlaylist Playlist) : SpotifyLookup;

    /// <summary>Spotify répond, mais il n'y a pas de playlist lisible publiquement à cette adresse.</summary>
    public sealed record NotFound : SpotifyLookup;

    /// <summary>Panne, délai, blocage, ou page qui n'a plus la forme attendue : l'état réel est inconnu, on peut réessayer.</summary>
    public sealed record Unavailable : SpotifyLookup;
}

/// <summary>Réglages de la lecture de la page Spotify, relus à chaud (<c>Catalogue:Spotify:*</c>) : une valeur invalide retombe sur le défaut.</summary>
public sealed class SpotifyOptions
{
    public const string Section = "Catalogue:Spotify";

    public const string DefaultAddress = "https://open.spotify.com";

    public const int DefaultTimeoutSeconds = 8;

    /// <summary>L'adresse du site de Spotify (https seulement, sans chemin) ; autre chose : défaut.</summary>
    [NotHotSetting("adresse du site de Spotify : réglée en SQL, jamais à l'écran")]
    public string Address { get; set; } = DefaultAddress;

    /// <summary>Le délai d'une lecture, en secondes (de 1 à 60) ; autre chose : défaut.</summary>
    [NotHotSetting("délai technique d'une lecture de page, réglé en SQL")]
    public int TimeoutSeconds { get; set; } = DefaultTimeoutSeconds;

    public Uri EffectiveAddress() =>
        Uri.TryCreate(Address, UriKind.Absolute, out var uri) && uri.Scheme == Uri.UriSchemeHttps && uri.AbsolutePath == "/" && uri.Query.Length == 0 && uri.UserInfo.Length == 0
            ? uri
            : new Uri(DefaultAddress);

    /// <summary>Ce qui s'applique : le délai demandé s'il est de 1 à 60 s, sinon le défaut.</summary>
    public int EffectiveTimeoutSeconds => TimeoutSeconds is >= 1 and <= 60 ? TimeoutSeconds : DefaultTimeoutSeconds;

    public TimeSpan EffectiveTimeout() => TimeSpan.FromSeconds(EffectiveTimeoutSeconds);
}

/// <summary>Lire une playlist Spotify publique par son identifiant.</summary>
public interface ISpotifyPlaylists
{
    Task<SpotifyLookup> ReadAsync(string playlistId, CancellationToken ct);

    /// <summary>Relit la page **sans passer par la mémoire** (une vérification dit l'état d'aujourd'hui) ; par défaut, une lecture ordinaire.</summary>
    Task<SpotifyLookup> ReadFreshAsync(string playlistId, CancellationToken ct) => ReadAsync(playlistId, ct);
}

/// <summary>
/// Lit la page publique d'intégration de Spotify (<c>open.spotify.com/embed/playlist/&lt;id&gt;</c>) : aucun compte ni clé, et ce n'est pas une API. Spotify rend les
/// 100 premiers morceaux (titre et artistes) dans le JSON de la page et rien au-delà ; il peut changer cette forme ou limiter les requêtes d'un serveur sans prévenir :
/// une page sans cette forme n'est jamais un « introuvable » mais un <see cref="SpotifyLookup.Unavailable"/> (rien ne s'en conclut, comme le piège 16). Ni audio ni
/// image Spotify ne sont gardés ; seuls l'artiste et le titre servent, pour retrouver le morceau chez Deezer. Gardée en mémoire (<see cref="DeezerOptions.EffectiveCache"/>)
/// pour qu'un nouveau tirage ne relise pas la page.
/// </summary>
public sealed partial class SpotifyEmbedClient(HttpClient http, DeezerCache cache, IOptionsMonitor<DeezerOptions> options, CatalogueTelemetry telemetry,
    ILogger<SpotifyEmbedClient> logger) : ISpotifyPlaylists
{
    /// <summary>Le nombre de morceaux que Spotify rend au plus dans cette page.</summary>
    public const int EmbedLimit = PlaylistContent.ConversionTrackLimit;

    /// <summary>Poids d'une playlist dans le cache (une recherche pèse 1, une liste de morceaux 20).</summary>
    private const int CacheSize = 20;

    [GeneratedRegex("<script id=\"__NEXT_DATA__\" type=\"application/json\">(?<json>.*?)</script>", RegexOptions.Singleline)]
    private static partial Regex NextData();

    public async Task<SpotifyLookup> ReadAsync(string playlistId, CancellationToken ct)
    {
        var key = $"spotify:playlist:{playlistId}";
        if (cache.Memory.TryGetValue(key, out SpotifyPlaylist? cached) && cached is not null)
            return new SpotifyLookup.Found(cached);

        return await ReadFreshAsync(playlistId, ct);
    }

    public async Task<SpotifyLookup> ReadFreshAsync(string playlistId, CancellationToken ct)
    {
        var key = $"spotify:playlist:{playlistId}";
        var lookup = await FetchAsync(playlistId, ct);
        if (lookup is SpotifyLookup.Found found)
        {
            var (sliding, max) = options.CurrentValue.EffectiveCache();
            cache.Memory.Set(key, found.Playlist, new MemoryCacheEntryOptions { SlidingExpiration = sliding, AbsoluteExpirationRelativeToNow = max, Size = CacheSize });
        }

        return lookup;
    }

    private async Task<SpotifyLookup> FetchAsync(string playlistId, CancellationToken ct)
    {
        try
        {
            using var response = await http.GetAsync(new Uri($"/embed/playlist/{playlistId}", UriKind.Relative), ct);
            if (response.StatusCode is HttpStatusCode.NotFound)
                return new SpotifyLookup.NotFound();
            if (!response.IsSuccessStatusCode)
            {
                SpotifyLog.Unreadable(logger, (int)response.StatusCode);
                return Failed(CatalogueTelemetry.SpotifyHttp);
            }

            var lookup = Parse(playlistId, await response.Content.ReadAsStringAsync(ct), logger);
            return lookup is SpotifyLookup.Unavailable ? Failed(CatalogueTelemetry.SpotifyUnreadable) : lookup;
        }
        catch (HttpRequestException)
        {
            // Jamais l'exception dans le journal : son message peut porter l'adresse, donc l'identifiant de la playlist collée (piège 36).
            SpotifyLog.Unreachable(logger, CatalogueTelemetry.SpotifyNetwork);
            return Failed(CatalogueTelemetry.SpotifyNetwork);
        }
        catch (TaskCanceledException) when (!ct.IsCancellationRequested)
        {
            // Un délai du client HTTP est un échec de Spotify, pas une annulation de l'appelant.
            SpotifyLog.Unreachable(logger, CatalogueTelemetry.SpotifyTimeout);
            return Failed(CatalogueTelemetry.SpotifyTimeout);
        }
    }

    private SpotifyLookup Failed(string reason)
    {
        telemetry.SpotifyReadFailed(reason);
        return new SpotifyLookup.Unavailable();
    }

    /// <summary>Lit le JSON de la page : l'entité <c>playlist</c> et sa liste de morceaux. Rien d'autre que le titre, l'artiste et le titre de chaque morceau.</summary>
    public static SpotifyLookup Parse(string playlistId, string html, ILogger logger)
    {
        var match = NextData().Match(html);
        if (!match.Success)
        {
            SpotifyLog.Unreadable(logger, 200);
            return new SpotifyLookup.Unavailable();
        }

        try
        {
            using var document = JsonDocument.Parse(match.Groups["json"].Value);
            if (!TryGetEntity(document.RootElement, out var entity))
            {
                // Pas d'entité du tout : la page n'a plus la forme attendue, rien ne s'en conclut (piège 16), jamais un « introuvable ».
                SpotifyLog.Unreadable(logger, 200);
                return new SpotifyLookup.Unavailable();
            }
            if (!entity.TryGetProperty("trackList", out var list) || list.ValueKind != JsonValueKind.Array)
                return new SpotifyLookup.NotFound();

            var title = entity.TryGetProperty("name", out var name) && name.ValueKind == JsonValueKind.String ? name.GetString() ?? "" : "";
            var tracks = new List<SpotifyTrack>();
            foreach (var item in list.EnumerateArray())
            {
                var trackTitle = Text(item, "title");
                var artist = Text(item, "subtitle");
                if (trackTitle.Length > 0 && artist.Length > 0)
                    tracks.Add(new SpotifyTrack(artist, trackTitle));
                if (tracks.Count == EmbedLimit)
                    break;
            }

            return new SpotifyLookup.Found(new SpotifyPlaylist(playlistId, title, tracks, CoverOf(entity)));
        }
        catch (JsonException)
        {
            SpotifyLog.Unreadable(logger, 200);
            return new SpotifyLookup.Unavailable();
        }
    }

    /// <summary>Le serveur d'images des playlists éditoriales de Spotify (<c>i.scdn.co</c>).</summary>
    public const string CoverHost = "i.scdn.co";

    /// <summary>Le domaine des images des playlists faites par des utilisateurs (<c>image-cdn-ak.spotifycdn.com</c>, <c>image-cdn-fa…</c>, <c>image-cdn-ig…</c> : le sous-domaine varie).</summary>
    public const string CoverDomain = "spotifycdn.com";

    /// <summary>Vrai pour <see cref="CoverHost"/> ou un sous-domaine de <see cref="CoverDomain"/> ; toute autre origine est ignorée.</summary>
    public static bool IsCoverHost(string host) =>
        host.Equals(CoverHost, StringComparison.OrdinalIgnoreCase) || host.EndsWith("." + CoverDomain, StringComparison.OrdinalIgnoreCase);

    /// <summary>L'adresse de l'image de la playlist (<c>coverArt.sources[0].url</c>), si elle est en https sur un serveur d'images de Spotify (<see cref="IsCoverHost"/>) et tient dans 300 caractères ; sinon <c>null</c>.</summary>
    private static string? CoverOf(JsonElement entity)
    {
        if (!entity.TryGetProperty("coverArt", out var art) || art.ValueKind != JsonValueKind.Object || !art.TryGetProperty("sources", out var sources) || sources.ValueKind != JsonValueKind.Array)
            return null;
        foreach (var source in sources.EnumerateArray())
        {
            var url = Text(source, "url");
            if (Uri.TryCreate(url, UriKind.Absolute, out var uri) && uri.Scheme == Uri.UriSchemeHttps && IsCoverHost(uri.Host) && uri.AbsoluteUri.Length <= 300)
                return uri.AbsoluteUri;
        }

        return null;
    }

    private static bool TryGetEntity(JsonElement root, out JsonElement entity)
    {
        entity = default;
        return root.TryGetProperty("props", out var props)
            && props.TryGetProperty("pageProps", out var pageProps)
            && pageProps.TryGetProperty("state", out var state)
            && state.TryGetProperty("data", out var data)
            && data.TryGetProperty("entity", out entity)
            && entity.ValueKind == JsonValueKind.Object;
    }

    private static string Text(JsonElement item, string property) =>
        item.TryGetProperty(property, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString()?.Trim() ?? "" : "";
}

/// <summary>Journaux de la lecture de Spotify : un code HTTP ou une raison seulement, jamais le lien collé ni un titre (pièges 36 et 29).</summary>
internal static partial class SpotifyLog
{
    [LoggerMessage(EventId = 1950, Level = LogLevel.Warning, Message = "Page Spotify illisible (HTTP {Status}) : sa forme a peut-être changé.")]
    public static partial void Unreadable(ILogger logger, int status);

    [LoggerMessage(EventId = 1951, Level = LogLevel.Warning, Message = "Page Spotify injoignable ({Reason}) : panne du réseau ou délai dépassé.")]
    public static partial void Unreachable(ILogger logger, string reason);
}
