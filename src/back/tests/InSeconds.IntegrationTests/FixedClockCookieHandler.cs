using System.Net;

namespace InSeconds.IntegrationTests;

/// <summary>
/// Garde les cookies d'un client de test comme un navigateur, sans leur date d'expiration : elle suit l'horloge du test, figée dans le
/// passé, alors que <see cref="CookieContainer"/> la compare à l'heure réelle. Un cookie de 90 jours posé par un test daté du 3 octobre
/// disparaissait donc à partir du 1er janvier. Une suppression (date de 1970) s'applique toujours ; la réponse n'est pas modifiée.
/// </summary>
internal sealed class FixedClockCookieHandler : DelegatingHandler
{
    private const string Expires = "expires=";
    private const string Deletion = "expires=Thu, 01 Jan 1970";

    private readonly CookieContainer _cookies = new();

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var uri = request.RequestUri!;
        if (_cookies.GetCookieHeader(uri) is { Length: > 0 } cookies)
            request.Headers.Add("Cookie", cookies);

        var response = await base.SendAsync(request, cancellationToken);
        if (response.Headers.TryGetValues("Set-Cookie", out var headers))
            foreach (var header in headers)
                _cookies.SetCookies(uri, WithoutExpiry(header));
        return response;
    }

    private static string WithoutExpiry(string header) =>
        header.Contains(Deletion, StringComparison.OrdinalIgnoreCase)
            ? header
            : string.Join(';', header.Split(';').Where(part => !part.TrimStart().StartsWith(Expires, StringComparison.OrdinalIgnoreCase)));
}
