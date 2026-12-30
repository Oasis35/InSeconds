using System.Text.Json;
using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Catalogue.Persistence.Conversion;
using InSeconds.Deezer;
using Microsoft.Extensions.Options;

namespace InSeconds.Api.Modules.Catalogue.Persistence.AppleMusic;

/// <summary>Lire une playlist Apple Music publique par son identifiant.</summary>
public interface IAppleMusicPlaylists
{
    Task<SourceLookup> ReadAsync(string playlistId, CancellationToken ct);

    /// <summary>Relit la page **sans passer par la mémoire** (une vérification dit l'état d'aujourd'hui) ; par défaut, une lecture ordinaire.</summary>
    Task<SourceLookup> ReadFreshAsync(string playlistId, CancellationToken ct) => ReadAsync(playlistId, ct);
}

/// <summary>
/// Lit la page publique d'une playlist (<c>music.apple.com/fr/playlist/&lt;id&gt;</c>) : aucun compte ni clé, et ce n'est pas une API. Apple rend les 300 premiers
/// morceaux (titre et artistes) dans le JSON de la page, et rien au-delà ; il peut changer cette forme sans prévenir : une page sans elle n'est jamais un « introuvable » mais un
/// <see cref="SourceLookup.Unavailable"/> (piège 16). Ni audio ni image Apple ne sont gardés ; seuls l'artiste et le titre servent, pour retrouver le morceau chez Deezer.
/// </summary>
public sealed class AppleMusicPageClient(HttpClient http, DeezerCache cache, IOptionsMonitor<DeezerOptions> options, CatalogueTelemetry telemetry,
    ILogger<AppleMusicPageClient> logger) : SourcePageClient(http, cache, options), IAppleMusicPlaylists
{
    /// <summary>Le domaine des images d'Apple Music (<c>is1-ssl.mzstatic.com</c> : le sous-domaine varie).</summary>
    public const string CoverDomain = "mzstatic.com";

    private const string DataStart = "id=\"serialized-server-data\">";

    private const string HeaderSection = "containerDetailHeaderLockup";

    private const string TrackSection = "trackLockup";

    private static readonly int PageLimit = PlaylistService.AppleMusic.TrackLimit()!.Value;

    protected override string CachePrefix => "apple";

    protected override Uri PageOf(string playlistId) => new(AppleMusicPlaylistLink.PathOf(playlistId), UriKind.Relative);

    protected override SourceLookup Read(string playlistId, string html) => Parse(playlistId, html);

    protected override void LogUnreadable(int status) => AppleMusicLog.Unreadable(logger, status);

    protected override void LogUnreachable(string reason) => AppleMusicLog.Unreachable(logger, reason);

    protected override void CountFailure(string reason) => telemetry.AppleMusicReadFailed(reason);

    /// <summary>
    /// Lit le JSON de la page : le titre et l'image de l'en-tête, puis l'artiste et le titre de chaque morceau. Une page où l'on lit moins de la moitié des morceaux qu'Apple
    /// annonce (ou aucun, sauf s'il en annonce zéro) a changé de forme : elle remplacerait une bonne liste par une liste amputée.
    /// </summary>
    public static SourceLookup Parse(string playlistId, string html)
    {
        var start = html.IndexOf(DataStart, StringComparison.Ordinal);
        var end = start < 0 ? -1 : html.IndexOf("</script>", start, StringComparison.Ordinal);
        if (end < 0)
            return new SourceLookup.Unavailable();
        try
        {
            using var document = JsonDocument.Parse(html.AsMemory(start + DataStart.Length, end - start - DataStart.Length));
            var sections = SectionsOf(document.RootElement).ToList();
            if (ItemsOf(sections, HeaderSection).FirstOrDefault() is not { ValueKind: JsonValueKind.Object } header)
                return new SourceLookup.Unavailable();

            var tracks = ItemsOf(sections, TrackSection)
                .Select(item => new SourceTrack(ArtistsOf(item), Text(item, "title")))
                .Where(track => track.Artist.Length > 0 && track.Title.Length > 0)
                .Take(PageLimit)
                .ToList();
            var announced = header.TryGetProperty("trackCount", out var count) && count.ValueKind == JsonValueKind.Number && count.TryGetInt32(out var value) ? value : -1;
            return (tracks.Count == 0 && announced != 0) || tracks.Count * 2 < Math.Min(announced, PageLimit)
                ? new SourceLookup.Unavailable()
                : new SourceLookup.Found(new SourcePlaylist(playlistId, Text(header, "title"), tracks, CoverOf(header)));
        }
        // InvalidOperationException : un caractère coupé en deux dans un texte (la moitié d'un emoji).
        catch (Exception exception) when (exception is JsonException or InvalidOperationException)
        {
            return new SourceLookup.Unavailable();
        }
    }

    /// <summary>Les sections de la page : <c>data[].data.sections[]</c>, la racine pouvant être l'objet ou directement sa liste.</summary>
    private static IEnumerable<JsonElement> SectionsOf(JsonElement root) =>
        Elements(root.ValueKind == JsonValueKind.Array ? root : Property(root, "data")).SelectMany(page => Elements(Property(Property(page, "data"), "sections")));

    private static IEnumerable<JsonElement> ItemsOf(IEnumerable<JsonElement> sections, string kind) =>
        sections.Where(section => Text(section, "itemKind") == kind).SelectMany(section => Elements(Property(section, "items")));

    /// <summary>
    /// Les artistes séparés par des virgules : la page les donne un par un (<c>subtitleLinks</c>), et réunis par « et » ou « &amp; » dans <c>artistName</c>, où l'on ne
    /// saurait pas dire si « A &amp; B » est un duo ou un groupe.
    /// </summary>
    private static string ArtistsOf(JsonElement item)
    {
        var names = Elements(Property(item, "subtitleLinks")).Select(link => Text(link, "title")).Where(name => name.Length > 0).ToList();
        return names.Count > 0 ? string.Join(", ", names) : Text(item, "artistName");
    }

    /// <summary>L'adresse de l'image de la playlist, si elle est en https chez Apple (<see cref="CoverDomain"/>) et tient dans 300 caractères ; sinon <c>null</c>.</summary>
    private static string? CoverOf(JsonElement header)
    {
        // Un modèle d'adresse : la taille et le format sont à remplir.
        var template = Text(Property(Property(header, "artwork"), "dictionary"), "url");
        var url = template.Replace("{w}", "300", StringComparison.Ordinal).Replace("{h}", "300", StringComparison.Ordinal)
            .Replace("{c}", "bb", StringComparison.Ordinal).Replace("{f}", "jpg", StringComparison.Ordinal);
        return !url.Contains('{', StringComparison.Ordinal) && Uri.TryCreate(url, UriKind.Absolute, out var uri) && uri.Scheme == Uri.UriSchemeHttps
            && uri.Host.EndsWith("." + CoverDomain, StringComparison.OrdinalIgnoreCase) && uri.AbsoluteUri.Length <= 300
                ? uri.AbsoluteUri
                : null;
    }

    private static JsonElement Property(JsonElement element, string name) => element.ValueKind == JsonValueKind.Object && element.TryGetProperty(name, out var value) ? value : default;

    private static IEnumerable<JsonElement> Elements(JsonElement element) => element.ValueKind == JsonValueKind.Array ? element.EnumerateArray() : [];

    private static string Text(JsonElement element, string name) =>
        Property(element, name) is { ValueKind: JsonValueKind.String } value ? value.GetString()!.Trim() : "";
}

/// <summary>Journaux de la lecture d'Apple Music : un code HTTP ou une raison seulement, jamais le lien collé ni un titre (pièges 36 et 29).</summary>
internal static partial class AppleMusicLog
{
    [LoggerMessage(EventId = 1952, Level = LogLevel.Warning, Message = "Page Apple Music illisible (HTTP {Status}) : sa forme a peut-être changé.")]
    public static partial void Unreadable(ILogger logger, int status);

    [LoggerMessage(EventId = 1953, Level = LogLevel.Warning, Message = "Page Apple Music injoignable ({Reason}) : panne du réseau ou délai dépassé.")]
    public static partial void Unreachable(ILogger logger, string reason);
}
