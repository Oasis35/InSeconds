using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;
using System.Text;
using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.MusicBrainz;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Wolverine;
using static InSeconds.IntegrationTests.Catalogue.CatalogueApi;

namespace InSeconds.IntegrationTests.Catalogue;

/// <summary>La fiche MusicBrainz des candidats du sas : demandée par code ISRC, gardée avec le candidat, rendue à l'admin.</summary>
public class CandidateMusicBrainzTests(PostgresFixture postgres) : IAsyncLifetime
{
    private static readonly Guid Recording = Guid.Parse("a502f559-f70c-4e0d-a5e5-e0cc319d0bd7");

    private readonly ScriptedRecordings _musicBrainz = new();
    private CatalogueApi _app = null!;

    public async ValueTask InitializeAsync()
    {
        _app = CatalogueApi.Create(await postgres.CreateDatabaseAsync(), configureServices: services =>
        {
            services.RemoveAll<IRecordingLookup>();
            services.AddSingleton<IRecordingLookup>(_musicBrainz);
        });
        _ = _app.Api.Server;
        // Le faux Deezer n'a pas de code ISRC.
        _app.Deezer.Intercept = (request, _) =>
        {
            var parts = request.RequestUri!.AbsolutePath.Trim('/').Split('/');
            if (parts is not ["track", var id])
                return Task.FromResult<HttpResponseMessage?>(null);

            var json = $$"""
                {"id": {{id}}, "title": "T", "preview": "", "artist": {"id": 1, "name": "A"}, "isrc": "SEAYD76{{int.Parse(id):D5}}"}
                """;
            return Task.FromResult<HttpResponseMessage?>(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(json, Encoding.UTF8, "application/json") });
        };
    }

    public ValueTask DisposeAsync() => _app.DisposeAsync();

    private Task<int> InsertAsync(long deezerId, string? isrc = null, string? dismissedAt = null) => _app.Api.ScalarAsync<int>(
        "INSERT INTO catalogue.candidates (id, deezer_track_id, status, artist, title, preview_status, created_at, isrc, dismissed_at) " +
        $"VALUES (nextval('catalogue.candidates_hilo'), {deezerId}, 1, 'Artiste {deezerId}', 'Titre {deezerId}', 1, now(), " +
        $"{(isrc is null ? "NULL" : $"'{isrc}'")}, {dismissedAt ?? "NULL"}) RETURNING id")!;

    private async Task InvokeAsync(object message)
    {
        using var scope = _app.Api.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<IMessageBus>().InvokeAsync(message, Ct);
        await Waiting.MessagesHandledAsync(_app.Api, Ct);
    }

    private async Task<CandidateItem> ItemAsync(int id) =>
        (await _app.Admin().GetFromJsonAsync<List<CandidateItem>>("/api/admin/catalogue/candidates", Ct))!.Single(c => c.Id == id);

    [Fact]
    public async Task LaFiche_EstGardee_RendueALAdmin_EtNEstDemandeeQuUneFois()
    {
        _musicBrainz.Recordings["SEAYD7601001"] = new RecordingLookup.Found(1976, "SE", Recording, IsCover: true);
        var known = await InsertAsync(1001);
        var unknown = await InsertAsync(1002, isrc: "SEAYD7601002");

        await InvokeAsync(new LookupCandidateMusicBrainz([known, unknown], FetchMissingIsrc: true));
        await InvokeAsync(new LookupCandidateMusicBrainz([known, unknown], FetchMissingIsrc: true));

        Assert.Equal(new CandidateRecording(Recording.ToString(), 1976, "SE", true, false), (await ItemAsync(known)).MusicBrainz);
        Assert.Null((await ItemAsync(unknown)).MusicBrainz);
        Assert.Equal(2, _musicBrainz.Calls);
    }

    [Fact]
    public async Task UnePanne_NeNoteRien_EtLeControleDeNuitReprend_SansLesEcartes()
    {
        _musicBrainz.Recordings["SEAYD7601001"] = new RecordingLookup.Found(1976, null, Recording, IsLive: true);
        var id = await InsertAsync(1001);
        var dismissed = await InsertAsync(1002, dismissedAt: "now()");
        _musicBrainz.Down = true;

        await InvokeAsync(new LookupCandidateMusicBrainz([id], FetchMissingIsrc: true));
        Assert.Null((await ItemAsync(id)).MusicBrainz);

        _musicBrainz.Down = false;
        await InvokeAsync(new BackfillCandidateMusicBrainz());
        await Waiting.UntilAsync(async () => (await ItemAsync(id)).MusicBrainz is not null, "La fiche n'a pas été demandée.", Ct);

        Assert.True((await ItemAsync(id)).MusicBrainz!.IsLive);
        Assert.Null((await ItemAsync(dismissed)).MusicBrainz);
        Assert.Equal(2, _musicBrainz.Calls);
    }

    [Fact]
    public async Task UnCodeQuiEchoue_NeRetientPasLesSuivants()
    {
        _musicBrainz.Broken = "SEAYD7601001";
        _musicBrainz.Recordings["SEAYD7601002"] = new RecordingLookup.Found(1976, null, Recording);
        var broken = await InsertAsync(1001, isrc: "SEAYD7601001");
        var next = await InsertAsync(1002, isrc: "SEAYD7601002");

        await InvokeAsync(new LookupCandidateMusicBrainz([broken, next]));

        Assert.Null((await ItemAsync(broken)).MusicBrainz);
        Assert.NotNull((await ItemAsync(next)).MusicBrainz);
    }

    // Les deux départs : la première lecture d'un candidat, et le contrôle de nuit.
    [Fact]
    public async Task LaPremiereLecture_EtLeControleDeNuit_DemandentLaFiche()
    {
        _musicBrainz.Recordings["SEAYD7601001"] = new RecordingLookup.Found(1976, null, Recording);
        _musicBrainz.Recordings["SEAYD7601002"] = new RecordingLookup.Found(1980, null, Recording);
        var added = await _app.Api.ScalarAsync<int>(
            "INSERT INTO catalogue.candidates (id, deezer_track_id, status, preview_status, created_at) " +
            "VALUES (nextval('catalogue.candidates_hilo'), 1001, 0, 0, now()) RETURNING id");

        await InvokeAsync(new ReadCandidates([added]));
        await Waiting.UntilAsync(async () => (await ItemAsync(added)).MusicBrainz is not null, "La première lecture ne l'a pas demandée.", Ct);

        var old = await InsertAsync(1002);
        using (var scope = _app.Api.Services.CreateScope())
            await ActivatorUtilities.CreateInstance<RefreshPreviewsJob>(scope.ServiceProvider).RunAsync(Ct);
        await Waiting.UntilAsync(async () => (await ItemAsync(old)).MusicBrainz is not null, "La tâche de nuit ne l'a pas demandée.", Ct);
    }

    private sealed class ScriptedRecordings : IRecordingLookup
    {
        private int _calls;

        public ConcurrentDictionary<string, RecordingLookup> Recordings { get; } = new();

        public volatile bool Down;

        public volatile string? Broken;

        public int Calls => _calls;

        public Task<RecordingLookup> LookupAsync(string isrc, CancellationToken ct)
        {
            Interlocked.Increment(ref _calls);
            return Task.FromResult(Down || isrc == Broken ? new RecordingLookup.Unavailable()
                : Recordings.GetValueOrDefault(isrc) ?? new RecordingLookup.NotFound());
        }
    }
}
