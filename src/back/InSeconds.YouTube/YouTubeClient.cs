using System.Globalization;
using System.Net.Http.Json;
using System.Text.Json;
using System.Xml;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace InSeconds.YouTube;

/// <summary>
/// Client HTTP de l'API YouTube Data v3 (clé d'API en paramètre <c>key</c>, seule façon de l'envoyer). La clé n'est jamais journalisée :
/// l'enregistrement retire les journaux automatiques du client HTTP (qui écriraient l'adresse), et ce client n'écrit ni adresse ni
/// exception de transport (dont le texte pourrait contenir l'adresse), seulement l'opération et le statut.
/// </summary>
public sealed class YouTubeClient(HttpClient http, ILogger<YouTubeClient> logger, IOptions<YouTubeOptions>? options = null)
    : IVideoSearch, IVideoDetailsSource
{
    private const int BatchSize = 50;
    private static readonly string[] QuotaReasons = ["quotaExceeded", "dailyLimitExceeded"];
    private static readonly string[] RateLimitReasons = ["rateLimitExceeded", "userRateLimitExceeded"];

    private readonly YouTubeOptions _options = options?.Value ?? new YouTubeOptions();

    private static readonly JsonSerializerOptions JsonOptions = new() { PropertyNameCaseInsensitive = true };

    public bool IsConfigured => !string.IsNullOrWhiteSpace(_options.ApiKey);

    public async Task<VideoSearchLookup> SearchAsync(string query, CancellationToken ct = default)
    {
        if (!IsConfigured)
            return new VideoSearchLookup.Unavailable();

        var result = await GetAsync<SearchResponse>(
            $"search?part=snippet&type=video&videoCategoryId=10&maxResults=5&q={Uri.EscapeDataString(query)}", "search", ct);
        return result.Outcome switch
        {
            Outcome.Ok => new VideoSearchLookup.Found(result.Body?.Items?
                .Select(i => i.Id?.VideoId)
                .Where(id => !string.IsNullOrEmpty(id))
                .Select(id => id!)
                .ToList() ?? []),
            Outcome.Quota => new VideoSearchLookup.QuotaExceeded(),
            Outcome.RateLimited => new VideoSearchLookup.RateLimited(),
            _ => new VideoSearchLookup.Unavailable(),
        };
    }

    public async Task<VideoDetailsLookup> GetVideosAsync(IReadOnlyCollection<string> videoIds, CancellationToken ct = default)
    {
        if (!IsConfigured)
            return new VideoDetailsLookup.Unavailable();

        var videos = new List<VideoDetails>();
        foreach (var batch in videoIds.Chunk(BatchSize))
        {
            var result = await GetAsync<VideosResponse>(
                $"videos?part=snippet,statistics,contentDetails,status&id={string.Join(',', batch.Select(Uri.EscapeDataString))}", "videos", ct);
            if (result.Outcome == Outcome.Quota)
                return new VideoDetailsLookup.QuotaExceeded();
            if (result.Outcome != Outcome.Ok)
                return new VideoDetailsLookup.Unavailable();

            videos.AddRange(result.Body?.Items?.Select(ToDetails).OfType<VideoDetails>() ?? []);
        }

        return new VideoDetailsLookup.Found(videos);
    }

    private static VideoDetails? ToDetails(VideoItem item)
    {
        if (string.IsNullOrEmpty(item.Id))
            return null;

        long? views = long.TryParse(item.Statistics?.ViewCount, NumberStyles.None, CultureInfo.InvariantCulture, out var v) ? v : null;
        return new VideoDetails(
            item.Id, item.Snippet?.Title ?? string.Empty, item.Snippet?.ChannelTitle ?? string.Empty, views,
            ParseDuration(item.ContentDetails?.Duration), ParseDate(item.Snippet?.PublishedAt), item.Status?.Embeddable ?? false);
    }

    private static DateTimeOffset? ParseDate(string? value) =>
        DateTimeOffset.TryParse(value, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var date) ? date : null;

    /// <summary>Durée ISO 8601 (<c>PT3M33S</c>) en secondes ; vide si elle est illisible ou nulle (direct : <c>P0D</c>).</summary>
    internal static int? ParseDuration(string? iso)
    {
        if (string.IsNullOrEmpty(iso))
            return null;
        try
        {
            var seconds = XmlConvert.ToTimeSpan(iso).TotalSeconds;
            return seconds is > 0 and < int.MaxValue ? (int)seconds : null;
        }
        catch (Exception e) when (e is FormatException or OverflowException)
        {
            return null;
        }
    }

    private async Task<Fetched<T>> GetAsync<T>(string relative, string operation, CancellationToken ct)
        where T : class
    {
        try
        {
            using var response = await http.GetAsync($"{relative}&key={Uri.EscapeDataString(_options.ApiKey!)}", ct);
            if (!response.IsSuccessStatusCode)
            {
                var reasons = response.StatusCode == System.Net.HttpStatusCode.Forbidden ? await ReadReasonsAsync(response, ct) : [];
                if (reasons.Any(r => QuotaReasons.Contains(r)))
                {
                    YouTubeLog.QuotaExceeded(logger, operation);
                    return new Fetched<T>(Outcome.Quota, null);
                }

                YouTubeLog.Refused(logger, operation, (int)response.StatusCode);
                var rateLimited = response.StatusCode == System.Net.HttpStatusCode.TooManyRequests || reasons.Any(r => RateLimitReasons.Contains(r));
                return new Fetched<T>(rateLimited ? Outcome.RateLimited : Outcome.Unavailable, null);
            }

            var body = await response.Content.ReadFromJsonAsync<T>(JsonOptions, ct);
            return new Fetched<T>(Outcome.Ok, body);
        }
        // Seule l'annulation demandée par l'appelant est relancée : le délai interne d'un HttpClient est un échec de YouTube (piège 13).
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception)
        {
            // L'exception n'est pas journalisée : son texte peut contenir l'adresse de la requête, donc la clé.
            YouTubeLog.RequestFailed(logger, operation);
            return new Fetched<T>(Outcome.Unavailable, null);
        }
    }

    private static async Task<IReadOnlyList<string>> ReadReasonsAsync(HttpResponseMessage response, CancellationToken ct)
    {
        try
        {
            var error = await response.Content.ReadFromJsonAsync<ErrorResponse>(JsonOptions, ct);
            return error?.Error?.Errors?.Select(e => e.Reason).OfType<string>().ToList() ?? [];
        }
        catch (JsonException)
        {
            return [];
        }
    }

    private enum Outcome
    {
        Ok,
        Quota,
        RateLimited,
        Unavailable,
    }

    private sealed record Fetched<T>(Outcome Outcome, T? Body);

    private sealed record ErrorResponse(ErrorBody? Error);

    private sealed record ErrorBody(List<ErrorItem>? Errors);

    private sealed record ErrorItem(string? Reason);

    private sealed record SearchResponse(List<SearchItem>? Items);

    private sealed record SearchItem(SearchId? Id);

    private sealed record SearchId(string? VideoId);

    private sealed record VideosResponse(List<VideoItem>? Items);

    private sealed record VideoItem(string? Id, Snippet? Snippet, Statistics? Statistics, ContentDetails? ContentDetails, VideoStatus? Status);

    private sealed record Snippet(string? Title, string? ChannelTitle, string? PublishedAt);

    private sealed record Statistics(string? ViewCount);

    private sealed record ContentDetails(string? Duration);

    private sealed record VideoStatus(bool? Embeddable);
}
