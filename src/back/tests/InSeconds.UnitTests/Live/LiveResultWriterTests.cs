using InSeconds.Api.Modules.Live.Application;
using InSeconds.Api.Modules.Live.Domain;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;

namespace InSeconds.UnitTests.Live;

/// <summary>L'écriture des morceaux joués, à part de la partie, et les règles de ce qui compte.</summary>
public class LiveResultWriterTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 27, 10, 0, 0, TimeSpan.Zero);

    private static PlayedTrack Played(int track, decimal seconds = 0.5m, bool artist = false, bool title = false, int? total = null) =>
        new(Guid.NewGuid(), Guid.NewGuid(), track, new StopResult(track, artist, title, 0, seconds, true, TimeSpan.FromSeconds(3)), Now, total);

    [Fact]
    public async Task LArretDeLApi_EcritCeQuiAttend_MemeApresUnEchec()
    {
        var ct = TestContext.Current.CancellationToken;
        var store = new SlowStore();
        await using var services = new ServiceCollection().AddScoped<ILiveResultStore>(_ => store).BuildServiceProvider();
        var queue = new LiveResultQueue();
        using var writer = new LiveResultWriter(queue, services.GetRequiredService<IServiceScopeFactory>(), NullLogger<LiveResultWriter>.Instance);
        await writer.StartAsync(ct);
        queue.Add([Played(1), Played(SlowStore.Broken), Played(3)]);

        await writer.StopAsync(ct);

        Assert.Equal([1, 3], store.Saved);
    }

    [Theory]
    [InlineData(true, false, true)]
    [InlineData(false, true, true)]
    [InlineData(false, false, false)]
    public void Trouve_LArtisteOuLeTitre(bool artist, bool title, bool found) => Assert.Equal(found, Played(1, artist: artist, title: title).Found);

    [Fact]
    public void SansRienEcouter_NeDitRienDeLaDifficulte()
    {
        Assert.False(Played(1, seconds: 0).CountsForDifficulty);
        Assert.True(Played(1).CountsForDifficulty);
    }

    [Theory]
    [InlineData(null, null)]
    [InlineData(0, null)]
    [InlineData(1200, 1200)]
    public void UnRecord_DemandeUnTrajetFini_EtDesPoints(int? total, int? candidate) => Assert.Equal(candidate, Played(1, total: total).RecordCandidate);

    private sealed class SlowStore : ILiveResultStore
    {
        public const int Broken = 2;

        public List<int> Saved { get; } = [];

        public async Task SaveAsync(PlayedTrack played, CancellationToken ct)
        {
            await Task.Delay(20, ct);
            if (played.TrackId == Broken)
                throw new InvalidOperationException("La base ne répond pas.");
            Saved.Add(played.TrackId);
        }

        public Task<int?> FindRecordAsync(Guid playerId, CancellationToken ct) => Task.FromResult<int?>(null);

        public Task<IReadOnlyList<BestTrip>> ListBestTripsAsync(DateTimeOffset since, IReadOnlyCollection<Guid>? players, CancellationToken ct) => Task.FromResult<IReadOnlyList<BestTrip>>([]);

        public Task<int> DeleteAnswersBeforeAsync(DateTimeOffset before, CancellationToken ct) => Task.FromResult(0);
    }
}
