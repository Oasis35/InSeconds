using InSeconds.Api.Modules.Catalogue.Persistence;
using InSeconds.Deezer;

namespace InSeconds.UnitTests.Catalogue;

public class DeezerPlaylistCoversTests
{
    private sealed class Images(Func<CancellationToken, Task<byte[]?>> download) : IPlaylistImageSource
    {
        public Task<byte[]?> DownloadImageAsync(string imageUrl, CancellationToken ct = default) => download(ct);
    }

    [Fact]
    public async Task SansAdresse_AucunAppel() =>
        Assert.Null(await new DeezerPlaylistCovers(new Images(_ => throw new InvalidOperationException("aucun appel attendu"))).ReadAsync(null, TestContext.Current.CancellationToken));

    [Fact]
    public async Task DelaiDepasse_Rien_MaisLAnnulationDeLAppelantEstRelancee()
    {
        var expired = new DeezerPlaylistCovers(new Images(_ => throw new OperationCanceledException()));

        Assert.Null(await expired.ReadAsync("https://x.dzcdn.net/a.jpg", TestContext.Current.CancellationToken));
        using var cancelled = new CancellationTokenSource();
        await cancelled.CancelAsync();
        await Assert.ThrowsAsync<OperationCanceledException>(() => expired.ReadAsync("https://x.dzcdn.net/a.jpg", cancelled.Token));
    }
}
