using System.Net;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.UnitTests.Support;

namespace InSeconds.UnitTests.Playlists;

public class DeezerPlaylistCoversTests
{
    private const string Url = "https://cdn-images.dzcdn.net/images/playlist/x/250x250.jpg";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private static DeezerPlaylistCovers Covers(Func<HttpResponseMessage> respond) =>
        new(new HttpClient(new StubHttpHandler((_, _) => Task.FromResult(respond()))));

    [Fact]
    public async Task Lit_LImageDeDeezer() =>
        Assert.Equal([1, 2], await Covers(() => new(HttpStatusCode.OK) { Content = new ByteArrayContent([1, 2]) }).ReadAsync(Url, Ct));

    [Theory]
    [InlineData(null)]
    [InlineData("http://cdn-images.dzcdn.net/x.jpg")]
    [InlineData("https://i.scdn.co/image/x")]
    [InlineData("https://dzcdn.net.exemple.test/x.jpg")]
    [InlineData("https://127.0.0.1/x.jpg")]
    public async Task UneAutreAdresse_AucunAppel(string? url) =>
        Assert.Null(await Covers(() => throw new InvalidOperationException("aucun appel attendu")).ReadAsync(url, Ct));

    [Fact]
    public async Task DeezerEnErreur_OuTropLent_Rien()
    {
        Assert.Null(await Covers(() => new(HttpStatusCode.NotFound)).ReadAsync(Url, Ct));
        Assert.Null(await Covers(() => throw new TaskCanceledException()).ReadAsync(Url, Ct));
    }
}
