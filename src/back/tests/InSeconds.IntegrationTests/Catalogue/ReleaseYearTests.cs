using System.Collections.Concurrent;
using System.Net;
using System.Text;
using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.MusicBrainz;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Wolverine;
using static InSeconds.IntegrationTests.Catalogue.CatalogueApi;

namespace InSeconds.IntegrationTests.Catalogue;

/// <summary>L'année des morceaux hors pool (<see cref="ITrackReleaseYears"/>) : Deezer en secours, MusicBrainz en arrière-plan, gardée pour tous.</summary>
public class ReleaseYearTests(PostgresFixture postgres) : IAsyncLifetime
{
    private readonly ScriptedMusicBrainz _musicBrainz = new();
    private CatalogueApi _app = null!;

    public async ValueTask InitializeAsync()
    {
        _app = CatalogueApi.Create(await postgres.CreateDatabaseAsync(), configureServices: services =>
        {
            services.RemoveAll<IRecordingLookup>();
            services.AddSingleton<IRecordingLookup>(_musicBrainz);
        });
        _ = _app.Api.Server;
        // Le faux Deezer n'a pas de code ISRC : chaque morceau lu en reçoit un, avec une date de réédition.
        _app.Deezer.Intercept = (request, _) =>
        {
            var parts = request.RequestUri!.AbsolutePath.Trim('/').Split('/');
            if (parts is not ["track", var id])
                return Task.FromResult<HttpResponseMessage?>(null);

            var json = $$"""
                {"id": {{id}}, "title": "T", "preview": "", "artist": {"id": 1, "name": "A"}, "release_date": "2008-06-02", "isrc": "SEAYD76{{int.Parse(id):D5}}"}
                """;
            return Task.FromResult<HttpResponseMessage?>(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(json, Encoding.UTF8, "application/json") });
        };
    }

    public ValueTask DisposeAsync() => _app.DisposeAsync();

    private async Task QueueAsync(params long[] ids)
    {
        using var scope = _app.Api.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<ITrackReleaseYears>().QueueAsync(ids, Ct);
    }

    private async Task<IReadOnlyDictionary<long, int>> PeekAsync(params long[] ids)
    {
        using var scope = _app.Api.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<ITrackReleaseYears>().PeekAsync(ids, Ct);
    }

    private Task WaitForCheckedAsync(int count) => Waiting.UntilAsync(
        async () => await _app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.track_release_years WHERE music_brainz_checked_at IS NOT NULL") == count,
        "MusicBrainz n'a pas été interrogé.", Ct);

    [Fact]
    public async Task LAnneeDeMusicBrainz_RemplaceCelleDeDeezer_EtNEstDemandeeQuUneFois()
    {
        _musicBrainz.Years["SEAYD7601001"] = 1976;

        await QueueAsync(1001, 1002);
        await WaitForCheckedAsync(2);
        _app.Time.Advance(ReleaseYearRequests.Quiet);
        await QueueAsync(1001, 1002);
        await Waiting.MessagesHandledAsync(_app.Api, Ct);

        var years = await PeekAsync(1001, 1002);
        // 1002 est inconnu de MusicBrainz : l'année de Deezer reste.
        Assert.Equal((1976, 2008), (years[1001], years[1002]));
        Assert.Equal(2, _musicBrainz.Calls);
    }

    [Fact]
    public async Task MusicBrainzSansReponse_GardeDeezer_PuisRedemande()
    {
        _musicBrainz.Down = true;
        await QueueAsync(1001);
        await Waiting.UntilAsync(() => _musicBrainz.Calls == 1, "MusicBrainz n'a pas été interrogé.", Ct);
        await Waiting.MessagesHandledAsync(_app.Api, Ct);
        Assert.Equal(2008, (await PeekAsync(1001))[1001]);

        _musicBrainz.Down = false;
        _musicBrainz.Years["SEAYD7601001"] = 1976;
        _app.Time.Advance(ReleaseYearRequests.Quiet);
        await QueueAsync(1001);
        await WaitForCheckedAsync(1);

        Assert.Equal(1976, (await PeekAsync(1001))[1001]);
    }

    [Fact]
    public async Task Piege16_DeezerSansReponse_NeNoteRien_PuisRedemande()
    {
        var answering = _app.Deezer.Intercept;
        var calls = 0;
        _app.Deezer.Intercept = (_, _) =>
        {
            Interlocked.Increment(ref calls);
            return Task.FromResult<HttpResponseMessage?>(new HttpResponseMessage(HttpStatusCode.ServiceUnavailable));
        };
        await QueueAsync(1001);
        await Waiting.UntilAsync(() => calls > 0, "Deezer n'a pas été interrogé.", Ct);
        await Waiting.MessagesHandledAsync(_app.Api, Ct);
        Assert.Equal(0L, await _app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.track_release_years"));

        _app.Deezer.Intercept = answering;
        _app.Time.Advance(ReleaseYearRequests.Quiet);
        await QueueAsync(1001);
        await WaitForCheckedAsync(1);

        Assert.Equal(2008, (await PeekAsync(1001))[1001]);
    }

    private sealed class ScriptedMusicBrainz : IRecordingLookup
    {
        private int _calls;

        public ConcurrentDictionary<string, int> Years { get; } = new();

        public volatile bool Down;

        public int Calls => _calls;

        public Task<RecordingLookup> LookupAsync(string isrc, CancellationToken ct)
        {
            Interlocked.Increment(ref _calls);
            RecordingLookup answer = Down ? new RecordingLookup.Unavailable()
                : Years.TryGetValue(isrc, out var year) ? new RecordingLookup.Found(year) : new RecordingLookup.NotFound();
            return Task.FromResult(answer);
        }
    }
}
