using System.Net;
using InSeconds.Deezer;
using InSeconds.UnitTests.Support;

namespace InSeconds.UnitTests.Deezer;

/// <summary>La résolution d'un lien court de partage Deezer : le lien réel (trois redirections), et les garde-fous contre un hôte étranger (SSRF).</summary>
public class ShortLinkResolverTests
{
    private const string Short = "https://link.deezer.com/s/358V8tPOndvs5XFfLCmLq";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Theory]
    [InlineData("https://link.deezer.com/s/358V8tPOndvs5XFfLCmLq")]
    [InlineData("  https://LINK.deezer.com/s/358V8tPOndvs5XFfLCmLq/  ")]
    [InlineData("link.deezer.com/s/358V8tPOndvs5XFfLCmLq")]
    [InlineData("https://link.deezer.com/s/358V8tPOndvs5XFfLCmLq?utm_source=x")]
    public void TryParseShortLink_AccepteLeLienDePartage(string input) => Assert.True(ShortLinkResolver.TryParseShortLink(input, out _));

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("http://link.deezer.com/s/358V8tPOndvs5XFfLCmLq")]
    [InlineData("https://link.deezer.com.evil.com/s/358V8tPOndvs5XFfLCmLq")]
    [InlineData("https://evil.com/link.deezer.com/s/358V8tPOndvs5XFfLCmLq")]
    [InlineData("https://link.deezer.com@evil.com/s/358V8tPOndvs5XFfLCmLq")]
    [InlineData("https://user@link.deezer.com/s/358V8tPOndvs5XFfLCmLq")]
    [InlineData("https://link.deezer.com:8443/s/358V8tPOndvs5XFfLCmLq")]
    [InlineData("https://www.deezer.com/s/358V8tPOndvs5XFfLCmLq")]
    [InlineData("https://link.deezer.com/")]
    [InlineData("https://link.deezer.com/x/358V8tPOndvs5XFfLCmLq")]
    [InlineData("https://link.deezer.com/s/ab")]
    [InlineData("https://link.deezer.com/s/../../etc")]
    [InlineData("https://link.deezer.com/s/358V8tPOndvs5XFfLCmLq/extra")]
    public void TryParseShortLink_RefuseLeReste(string? input) => Assert.False(ShortLinkResolver.TryParseShortLink(input, out _));

    [Fact]
    public async Task LienReel_TroisRedirections_RendLIdentifiantDeLaPlaylist()
    {
        var handler = Chain(
            ("link.deezer.com", "/s/358V8tPOndvs5XFfLCmLq", "https://link.deezer.com/?awf=https%3A%2F%2Fwww.deezer.com%2Fplaylist%2F15759734101&dest=x"),
            ("link.deezer.com", "/", "https://www.deezer.com/playlist/15759734101?host=2066213082&utm_campaign=clipboard-generic"));

        var lookup = await Create(handler).ResolvePlaylistAsync(Short, Ct);

        Assert.Equal(new ShortLinkLookup.Found(15759734101), lookup);
        Assert.Equal(2, handler.Requests.Count);
    }

    [Fact]
    public async Task LocationRelative_EstResolueSurLHoteCourant()
    {
        var handler = Chain(
            ("link.deezer.com", "/s/358V8tPOndvs5XFfLCmLq", "/redirect"),
            ("link.deezer.com", "/redirect", "https://deezer.com/fr/playlist/42"));

        Assert.Equal(new ShortLinkLookup.Found(42), await Create(handler).ResolvePlaylistAsync(Short, Ct));
    }

    [Theory]
    [InlineData("https://www.deezer.com/fr/album/123")]
    [InlineData("https://www.deezer.com/track/123")]
    [InlineData("https://www.deezer.com/playlist/abc")]
    [InlineData("https://www.deezer.com/")]
    public async Task LienVersUneAutrePage_NEstPasUnePlaylist(string target)
    {
        var handler = Chain(("link.deezer.com", "/s/358V8tPOndvs5XFfLCmLq", target));

        Assert.IsType<ShortLinkLookup.NotAPlaylist>(await Create(handler).ResolvePlaylistAsync(Short, Ct));
    }

    [Theory]
    [InlineData("https://evil.com/playlist/123")]
    [InlineData("https://www.deezer.com.evil.com/playlist/123")]
    [InlineData("http://www.deezer.com/playlist/123")]
    [InlineData("https://www.deezer.com:8443/playlist/123")]
    [InlineData("https://user@www.deezer.com/playlist/123")]
    [InlineData("http://169.254.169.254/latest/meta-data")]
    [InlineData("https://localhost/playlist/123")]
    [InlineData("https://api.deezer.com/playlist/123")]
    public async Task RedirectionVersUnHoteEtranger_EstRefusee_SansLaSuivre(string target)
    {
        var handler = Chain(("link.deezer.com", "/s/358V8tPOndvs5XFfLCmLq", target));

        Assert.IsType<ShortLinkLookup.NotAPlaylist>(await Create(handler).ResolvePlaylistAsync(Short, Ct));
        Assert.Single(handler.Requests);
    }

    [Fact]
    public async Task TropDeRedirections_Indisponible()
    {
        var handler = new RecordingHandler((_, _) => Redirect("https://link.deezer.com/s/AAAAAAAAAA"));

        Assert.IsType<ShortLinkLookup.Unavailable>(await Create(handler).ResolvePlaylistAsync(Short, Ct));
        Assert.Equal(ShortLinkResolver.MaxHops + 1, handler.Requests.Count);
    }

    [Theory]
    [InlineData(HttpStatusCode.NotFound, typeof(ShortLinkLookup.NotAPlaylist))]
    [InlineData(HttpStatusCode.OK, typeof(ShortLinkLookup.NotAPlaylist))]
    [InlineData(HttpStatusCode.InternalServerError, typeof(ShortLinkLookup.Unavailable))]
    [InlineData(HttpStatusCode.TooManyRequests, typeof(ShortLinkLookup.Unavailable))]
    [InlineData(HttpStatusCode.Forbidden, typeof(ShortLinkLookup.Unavailable))]
    public async Task ReponseSansRedirection(HttpStatusCode status, Type expected)
    {
        var handler = new RecordingHandler((_, _) => Task.FromResult(new HttpResponseMessage(status)));

        Assert.IsType(expected, await Create(handler).ResolvePlaylistAsync(Short, Ct));
    }

    [Fact]
    public async Task RedirectionSansLocation_Indisponible()
    {
        var handler = new RecordingHandler((_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.MovedPermanently)));

        Assert.IsType<ShortLinkLookup.Unavailable>(await Create(handler).ResolvePlaylistAsync(Short, Ct));
    }

    [Fact]
    public async Task ErreurReseau_Indisponible()
    {
        var handler = new RecordingHandler((_, _) => throw new HttpRequestException("boom"));

        Assert.IsType<ShortLinkLookup.Unavailable>(await Create(handler).ResolvePlaylistAsync(Short, Ct));
    }

    [Fact]
    public async Task DelaiInterne_Indisponible_PasUneAnnulation()
    {
        var handler = new RecordingHandler((_, _) => throw new TaskCanceledException("timeout"));

        Assert.IsType<ShortLinkLookup.Unavailable>(await Create(handler).ResolvePlaylistAsync(Short, Ct));
    }

    [Fact]
    public async Task AnnulationDeLAppelant_EstRelancee()
    {
        using var cts = new CancellationTokenSource();
        await cts.CancelAsync();
        var handler = new RecordingHandler((_, token) => { token.ThrowIfCancellationRequested(); return Redirect("https://www.deezer.com/playlist/1"); });

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => Create(handler).ResolvePlaylistAsync(Short, cts.Token));
    }

    [Fact]
    public async Task LienInvalide_NAppellePersonne()
    {
        var handler = new RecordingHandler((_, _) => Redirect("https://www.deezer.com/playlist/1"));

        Assert.IsType<ShortLinkLookup.NotAPlaylist>(await Create(handler).ResolvePlaylistAsync("https://evil.com/s/358V8tPOndvs5XFfLCmLq", Ct));
        Assert.Empty(handler.Requests);
    }

    private static ShortLinkResolver Create(HttpMessageHandler handler) => new(new HttpClient(handler), new CapturingLogger<ShortLinkResolver>());

    private static Task<HttpResponseMessage> Redirect(string location)
    {
        var response = new HttpResponseMessage(HttpStatusCode.MovedPermanently);
        response.Headers.Location = new Uri(location, UriKind.RelativeOrAbsolute);
        return Task.FromResult(response);
    }

    /// <summary>Une chaîne de redirections : chaque étape attend (hôte, chemin) et renvoie une redirection vers l'adresse suivante.</summary>
    private static RecordingHandler Chain(params (string Host, string Path, string Next)[] steps) => new((request, _) =>
    {
        var step = steps.FirstOrDefault(s => s.Host == request.RequestUri!.Host && s.Path == request.RequestUri.AbsolutePath);
        return step.Next is null
            ? Task.FromResult(new HttpResponseMessage(HttpStatusCode.NotFound))
            : Redirect(step.Next);
    });

    private sealed class RecordingHandler(Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> respond) : HttpMessageHandler
    {
        public List<Uri> Requests { get; } = [];

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Requests.Add(request.RequestUri!);
            return respond(request, cancellationToken);
        }
    }
}
