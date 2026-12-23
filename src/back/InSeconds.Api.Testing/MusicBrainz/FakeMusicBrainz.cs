using System.Net;
using System.Text;
using InSeconds.MusicBrainz;

namespace InSeconds.Api.Testing.MusicBrainz;

/// <summary>Jamais le vrai MusicBrainz en test : chaque code ISRC lui est inconnu.</summary>
public static class FakeMusicBrainz
{
    public static IServiceCollection AddFakeMusicBrainz(this IServiceCollection services) =>
        services.ReplaceMusicBrainzHttpHandler(_ => new UnknownIsrcHandler());

    private sealed class UnknownIsrcHandler : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            Task.FromResult(new HttpResponseMessage(HttpStatusCode.NotFound)
            {
                Content = new StringContent("""{"error":"Not Found"}""", Encoding.UTF8, "application/json"),
            });
    }
}
