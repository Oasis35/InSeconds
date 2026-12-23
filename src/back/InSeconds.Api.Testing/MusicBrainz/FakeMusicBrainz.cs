using System.Collections.Concurrent;
using System.Net;
using System.Text;
using InSeconds.MusicBrainz;

namespace InSeconds.Api.Testing.MusicBrainz;

/// <summary>Ce que le faux MusicBrainz connaît : par défaut, aucun code ISRC.</summary>
public sealed class FakeMusicBrainzState
{
    public ConcurrentDictionary<string, int> Years { get; } = new();

    /// <summary>Le pays de l'artiste d'un code connu (avec son année dans <see cref="Years"/>).</summary>
    public ConcurrentDictionary<string, string> Countries { get; } = new();
}

/// <summary>Jamais le vrai MusicBrainz en test.</summary>
public static class FakeMusicBrainz
{
    public static IServiceCollection AddFakeMusicBrainz(this IServiceCollection services)
    {
        services.AddSingleton<FakeMusicBrainzState>();
        return services.ReplaceMusicBrainzHttpHandler(sp => new Handler(sp.GetRequiredService<FakeMusicBrainzState>()));
    }

    private sealed class Handler(FakeMusicBrainzState state) : HttpMessageHandler
    {
        private string Credit(string isrc) => state.Countries.TryGetValue(isrc, out var country)
            ? $$$$""","artist-credit":[{"name":"A","joinphrase":"","artist":{"id":"d87e52c5-bb8d-4da8-b941-9f4928627dc8","name":"A","country":"{{{{country}}}}"}}]"""
            : "";

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var isrc = request.RequestUri!.Segments[^1];
            var (status, body) = state.Years.TryGetValue(isrc, out var year)
                ? (HttpStatusCode.OK, $$$$"""{"isrc":"{{{{isrc}}}}","recordings":[{"id":"a502f559-f70c-4e0d-a5e5-e0cc319d0bd7","title":"T","first-release-date":"{{{{year}}}}"{{{{Credit(isrc)}}}}}]}""")
                : (HttpStatusCode.NotFound, """{"error":"Not Found"}""");
            return Task.FromResult(new HttpResponseMessage(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") });
        }
    }
}
