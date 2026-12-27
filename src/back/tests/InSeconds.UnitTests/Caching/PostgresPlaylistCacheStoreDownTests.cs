using InSeconds.Api.Infrastructure.Caching;
using InSeconds.UnitTests.Support;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace InSeconds.UnitTests.Caching;

/// <summary>Le second niveau du cache des playlists quand la base ne répond pas : un « absent » journalisé, jamais une lecture en échec.</summary>
public class PostgresPlaylistCacheStoreDownTests
{
    private readonly CapturingLogger<PostgresPlaylistCacheStore> _logger = new();

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private static TimeSpan Hour => TimeSpan.FromHours(1);

    private PostgresPlaylistCacheStore Store => new(new BrokenScopes(), _logger);

    [Fact]
    public async Task LesLectures_RendentAbsent()
    {
        Assert.Null(await Store.GetAsync("k", Hour, Hour, Ct));
        Assert.Null(await Store.GetStaleAsync("k", Hour, Hour, Ct));
        AssertWarnings(2);
    }

    [Fact]
    public async Task LesEcrituresEtLeRetrait_NEchouentPas()
    {
        await Store.SetAsync("k", "{}", Hour, Hour, Ct);
        await Store.RemoveByPrefixAsync("k", Ct);
        AssertWarnings(2);
    }

    private void AssertWarnings(int count)
    {
        Assert.Equal(count, _logger.Entries.Count);
        Assert.All(_logger.Entries, entry => Assert.Equal(LogLevel.Warning, entry.Level));
    }

    private sealed class BrokenScopes : IServiceScopeFactory
    {
        public IServiceScope CreateScope() => throw new InvalidOperationException("La base ne répond pas.");
    }
}
