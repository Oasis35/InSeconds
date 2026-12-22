using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Catalogue.Domain;
using InSeconds.Deezer;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Wolverine;
using static InSeconds.IntegrationTests.Catalogue.CatalogueApi;
using ContractKind = InSeconds.Api.Modules.Catalogue.Contracts.SubstitutionKind;

namespace InSeconds.IntegrationTests.Catalogue;

/// <summary>
/// Les remplacements d'extraits (<c>catalogue.deezer_substitutions</c>, <see cref="ITrackSubstitutions"/>) : table neutre, lecture seule, mise en file, refus
/// d'un couple (jamais reproposé) et purge des lignes dormantes. Le chercheur de version est un faux : Deezer n'est pas en jeu ici.
/// </summary>
public class SubstitutionTests(PostgresFixture postgres) : IAsyncLifetime
{
    private static readonly SubstitutionRequest Muet = new(100, "Daft Punk", "One More Time", 320);

    private CatalogueApi _app = null!;
    private ScriptedFinder _finder = null!;

    public async ValueTask InitializeAsync() => await StartAsync();

    public ValueTask DisposeAsync() => _app.DisposeAsync();

    private async Task StartAsync(Dictionary<string, string>? settings = null)
    {
        if (_app is not null)
            await _app.DisposeAsync();

        _finder = new ScriptedFinder();
        _app = CatalogueApi.Create(
            await postgres.CreateDatabaseAsync(),
            settings ?? new Dictionary<string, string>(),
            services => services.Replace(ServiceDescriptor.Singleton<IPlayableVersionFinder>(_finder)));
        _ = _app.Api.Server;
    }

    private static DeezerTrack Replacement(long id = 200, string? isrc = "FRZ039800212") =>
        new(id, "Daft Punk", "One More Time", "https://p/x.mp3", null, 2001, 500, 77, 12, 321, isrc);

    private async Task<T> InScope<T>(Func<IServiceProvider, Task<T>> action)
    {
        await using var scope = _app.Api.Services.CreateAsyncScope();
        return await action(scope.ServiceProvider);
    }

    private async Task<bool> ResolveAsync(params SubstitutionRequest[] requests) =>
        await InScope(async sp =>
        {
            var result = await sp.GetRequiredService<SubstitutionResolver>().ResolveAsync(requests, SubstitutionOrigin.HandMade, 100, SubstitutionResolver.MaxRunDuration, Ct);
            return result.Resolved > 0;
        });

    /// <summary>Un message, puis celui qu'il remet en file, jusqu'au dernier ; rend combien de recherches chacun a faites.</summary>
    private async Task<List<int>> HandleChainAsync(IReadOnlyList<SubstitutionRequest> muets)
    {
        var perMessage = new List<int>();
        for (var next = new ResolveSubstitutions(muets, SubstitutionOrigin.HandMade); next is not null;)
        {
            var before = _finder.Calls;
            var message = next;
            next = await InScope(sp => ResolveSubstitutionsHandler.Handle(
                message, sp.GetRequiredService<SubstitutionResolver>(), sp.GetRequiredService<SubstitutionActivity>(), sp.GetRequiredService<SubstitutionAttempts>(), sp.GetServices<IPlaylistSearchListener>(),
                sp.GetRequiredService<IOptionsMonitor<SubstitutionOptions>>(), sp.GetRequiredService<IMessageBus>(), NullLogger<ResolveSubstitutions>.Instance, Ct));
            perMessage.Add(_finder.Calls - before);
        }

        return perMessage;
    }

    private Task<IReadOnlyDictionary<long, SubstitutionInfo>> ApplyAsync(params long[] ids) =>
        InScope(sp => sp.GetRequiredService<ITrackSubstitutions>().ApplyAsync(ids, Ct));

    private sealed class BrokenListener : IPlaylistSearchListener
    {
        public Task SearchEndedAsync(long deezerPlaylistId, IReadOnlyList<SearchedTitle> searched, CancellationToken ct) => throw new InvalidOperationException("base en panne");
    }

    private Task<ResolveSubstitutions?> HandleAsync(ResolveSubstitutions message, params IPlaylistSearchListener[] listeners) =>
        InScope(sp => ResolveSubstitutionsHandler.Handle(
            message, sp.GetRequiredService<SubstitutionResolver>(), sp.GetRequiredService<SubstitutionActivity>(), sp.GetRequiredService<SubstitutionAttempts>(), listeners,
            sp.GetRequiredService<IOptionsMonitor<SubstitutionOptions>>(), sp.GetRequiredService<IMessageBus>(), NullLogger<ResolveSubstitutions>.Instance, Ct));

    [Fact]
    public async Task UnAbonneQuiEchoue_NeFaitPasEchouerLaRecherche()
    {
        _finder.Answer = new PlayableVersionLookup.Found(Replacement(), InSeconds.Deezer.SubstitutionKind.SameIsrc);

        Assert.Null(await HandleAsync(new ResolveSubstitutions([Muet], SubstitutionOrigin.DeezerPlaylist, 7), new BrokenListener()));
        Assert.Single(await ApplyAsync(100));
    }

    [Fact]
    public async Task UneRechercheQuiPlante_NeResteJamaisEnCours()
    {
        _finder.OnCall = () => throw new InvalidOperationException("panne");

        await Assert.ThrowsAsync<InvalidOperationException>(() => HandleAsync(new ResolveSubstitutions([Muet], SubstitutionOrigin.DeezerPlaylist, 7)));

        var activity = _app.Api.Services.GetRequiredService<SubstitutionActivity>();
        Assert.Equal(SubstitutionSearchState.Idle, activity.StateOf([100]).State);
    }

    [Fact]
    public async Task UnRemplacementTrouve_EstEnregistre_AvecLesMetadonneesDesDeux()
    {
        _finder.Answer = new PlayableVersionLookup.Found(Replacement(), InSeconds.Deezer.SubstitutionKind.SameIsrc);

        Assert.True(await ResolveAsync(Muet with { Isrc = "FRZ039800212" }));

        var applied = await ApplyAsync(100, 101);
        var info = Assert.Single(applied).Value;
        Assert.Equal(100, info.OriginalDeezerTrackId);
        Assert.Equal(200, info.ReplacementDeezerTrackId);
        Assert.Equal(ContractKind.SameIsrc, info.Kind);
        Assert.Equal(77, info.ReplacementAlbumId);
        Assert.Equal("Daft Punk", await _app.Api.ScalarAsync<string>("SELECT original_artist FROM catalogue.deezer_substitutions"));
        Assert.Equal(3, await _app.Api.ScalarAsync<short>("SELECT origin FROM catalogue.deezer_substitutions"));
    }

    [Fact]
    public async Task UneRechercheLente_SArreteAvantLes60SecondesDeWolverine_EtLeResteRepartEnFile()
    {
        await StartAsync(new Dictionary<string, string> { ["Catalogue:Substitution:BatchPauseSeconds"] = "0" });
        _finder.Answer = new PlayableVersionLookup.NoneFound();
        _finder.OnCall = () => _app.Time.Advance(TimeSpan.FromSeconds(1));
        var muets = Enumerable.Range(0, 90).Select(i => Muet with { OriginalDeezerTrackId = 1000 + i }).ToList();

        var perMessage = await HandleChainAsync(muets);

        // Quatre-vingt-dix recherches d'une seconde : un seul message serait coupé à 60 s, et la suite perdue.
        Assert.All(perMessage, searches => Assert.InRange(searches, 1, (int)SubstitutionResolver.MaxRunDuration.TotalSeconds));
        Assert.Equal(90, perMessage.Sum());
    }

    [Fact]
    public async Task UneRechercheEnLigne_ALaDureeDUneRequete_PasCelleDUnMessage()
    {
        _finder.Answer = new PlayableVersionLookup.NoneFound();
        _finder.OnCall = () => _app.Time.Advance(TimeSpan.FromSeconds(1));

        var progress = await InScope(sp => sp.GetRequiredService<ITrackSubstitutions>().ResolveNowAsync(
            [.. Enumerable.Range(0, 30).Select(i => Muet with { OriginalDeezerTrackId = 1000 + i })], SubstitutionOrigin.HandMade, Ct));

        Assert.Equal((20, 10), (_finder.Calls, progress.Left));
    }

    [Fact]
    public async Task LesLotsSEnchainentParLaFile_JusquAuDernierTitre()
    {
        await StartAsync(new Dictionary<string, string>
        {
            ["Catalogue:Substitution:MaxPerBackgroundRun"] = "2",
            ["Catalogue:Substitution:BatchPauseSeconds"] = "0",
        });
        _finder.Answer = new PlayableVersionLookup.NoneFound();

        await InScope(sp => sp.GetRequiredService<ITrackSubstitutions>().QueueAsync(
            [.. Enumerable.Range(0, 5).Select(i => Muet with { OriginalDeezerTrackId = 100 + i })], SubstitutionOrigin.HandMade, Ct));

        await Waiting.UntilAsync(() => _finder.Calls >= 5, "La suite des lots n'est pas repartie en file.", Ct);
        await Waiting.MessagesHandledAsync(_app.Api, Ct);
        Assert.Equal(5, _finder.Calls);
    }

    [Fact]
    public async Task LesLotsSEnchainentTousSeuls_JusquAuDernierTitre()
    {
        await StartAsync(new Dictionary<string, string>
        {
            ["Catalogue:Substitution:MaxPerBackgroundRun"] = "2",
            ["Catalogue:Substitution:BatchPauseSeconds"] = "0",
        });
        _finder.Answer = new PlayableVersionLookup.NoneFound();
        var muets = Enumerable.Range(0, 5).Select(i => Muet with { OriginalDeezerTrackId = 100 + i }).ToList();

        await HandleChainAsync(muets);

        Assert.Equal(5, _finder.Calls);
    }

    [Fact]
    public async Task Piege16_DeezerSansReponseAuMilieuDesLots_ArreteToutLaBoucle()
    {
        await StartAsync(new Dictionary<string, string>
        {
            ["Catalogue:Substitution:MaxPerBackgroundRun"] = "2",
            ["Catalogue:Substitution:BatchPauseSeconds"] = "0",
        });
        _finder.Answer = new PlayableVersionLookup.NoneFound();
        _finder.UnavailableFromCall = 3;
        var muets = Enumerable.Range(0, 6).Select(i => Muet with { OriginalDeezerTrackId = 100 + i }).ToList();

        await HandleChainAsync(muets);

        Assert.Equal(3, _finder.Calls);
        Assert.Equal(0, await _app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.deezer_substitutions"));
    }

    [Fact]
    public async Task Piege16_UnePanne_ProgrammeUneSeuleRelanceParTitre_EtJamaisApresLaTroisieme()
    {
        _finder.Answer = new PlayableVersionLookup.Unavailable();
        Task<long> ScheduledAsync() => _app.Api.ScalarAsync<long>("SELECT count(*) FROM messaging.wolverine_incoming_envelopes WHERE status = 'Scheduled'");
        async Task HandleAsync(int retries) => await InScope(sp => ResolveSubstitutionsHandler.Handle(
            new ResolveSubstitutions([Muet], SubstitutionOrigin.HandMade, Retries: retries), sp.GetRequiredService<SubstitutionResolver>(), sp.GetRequiredService<SubstitutionActivity>(),
            sp.GetRequiredService<SubstitutionAttempts>(), sp.GetServices<IPlaylistSearchListener>(), sp.GetRequiredService<IOptionsMonitor<SubstitutionOptions>>(),
            sp.GetRequiredService<IMessageBus>(), NullLogger<ResolveSubstitutions>.Instance, Ct));

        await HandleAsync(0);
        await HandleAsync(0);
        Assert.Equal(1, await ScheduledAsync());

        await HandleAsync(ResolveSubstitutionsHandler.MaxRetries);
        Assert.Equal(1, await ScheduledAsync());
    }

    [Fact]
    public async Task LesLotsParDefaut_TraitentPlusDeCentTitresSansPlafond()
    {
        await StartAsync(new Dictionary<string, string> { ["Catalogue:Substitution:BatchPauseSeconds"] = "0" });
        _finder.Answer = new PlayableVersionLookup.NoneFound();
        var muets = Enumerable.Range(0, 250).Select(i => Muet with { OriginalDeezerTrackId = 1000 + i }).ToList();

        await HandleChainAsync(muets);

        Assert.Equal(250, _finder.Calls);
    }

    [Fact]
    public async Task Piege16_DeezerSansReponse_NeCreeRienEtArreteLePassage()
    {
        _finder.Answer = new PlayableVersionLookup.Unavailable();

        var result = await InScope(sp => sp.GetRequiredService<SubstitutionResolver>().ResolveAsync(
            [Muet, Muet with { OriginalDeezerTrackId = 101 }, Muet with { OriginalDeezerTrackId = 102 }], SubstitutionOrigin.DeezerPlaylist, 100, SubstitutionResolver.MaxRunDuration, Ct));

        Assert.Equal((0, 0, true), (result.Resolved, result.None, result.Unavailable));
        Assert.Equal([100L, 101L, 102L], result.Rest.Select(r => r.OriginalDeezerTrackId));
        Assert.Equal(1, _finder.Calls);
        Assert.Equal(0, await _app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.deezer_substitutions"));
    }

    [Fact]
    public async Task SansVersion_NEcritAucuneLigne()
    {
        _finder.Answer = new PlayableVersionLookup.NoneFound();

        Assert.False(await ResolveAsync(Muet));

        Assert.Equal(0, await _app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.deezer_substitutions"));
    }

    [Fact]
    public async Task UnTitreSansVersion_NEstPasCherchePendant24h_PuisOui()
    {
        _finder.Answer = new PlayableVersionLookup.NoneFound();
        await ResolveAsync(Muet);
        await ResolveAsync(Muet);
        Assert.Empty(await InScope(sp => sp.GetRequiredService<ITrackSubstitutions>().QueueAsync([Muet], SubstitutionOrigin.DeezerPlaylist, Ct)));

        Assert.Equal(1, _finder.Calls);

        _app.Time.Advance(TimeSpan.FromHours(25));
        await ResolveAsync(Muet);

        Assert.Equal(2, _finder.Calls);
    }

    [Fact]
    public async Task Piege16_UnePanneDeDeezer_NEstJamaisNoteCommeSansVersion()
    {
        _finder.Answer = new PlayableVersionLookup.Unavailable();
        await ResolveAsync(Muet);
        _finder.Answer = new PlayableVersionLookup.NoneFound();

        await ResolveAsync(Muet);

        Assert.Equal(2, _finder.Calls);
    }

    [Fact]
    public async Task UnCoupleRefuse_NEstJamaisRepropose_EtResteEnBase()
    {
        _finder.Answer = new PlayableVersionLookup.Found(Replacement(), InSeconds.Deezer.SubstitutionKind.CloseVersion);
        await ResolveAsync(Muet);
        Assert.True(await InScope(sp => sp.GetRequiredService<ITrackSubstitutions>().RejectAsync(100, Ct)));

        // Le chercheur retrouve le même remplaçant : le couple refusé n'est pas reproposé, et l'original n'est plus mis en file.
        Assert.False(await ResolveAsync(Muet));
        Assert.Empty(await InScope(sp => sp.GetRequiredService<ITrackSubstitutions>().QueueAsync([Muet], SubstitutionOrigin.HandMade, Ct)));

        Assert.Empty(await ApplyAsync(100));
        Assert.Equal(1, await _app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.deezer_substitutions WHERE status = 1 AND rejected_at IS NOT NULL"));
        Assert.Equal(1, await _app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.deezer_substitutions"));
        Assert.False(await InScope(sp => sp.GetRequiredService<ITrackSubstitutions>().RejectAsync(100, Ct)));
    }

    [Fact]
    public async Task PeekRejectedAsync_RendLesCouplesRefuses_AvecLOriginal_SansRienEcrire()
    {
        _finder.Answer = new PlayableVersionLookup.Found(Replacement(), InSeconds.Deezer.SubstitutionKind.CloseVersion);
        await ResolveAsync(Muet);
        Assert.Empty(await InScope(sp => sp.GetRequiredService<ITrackSubstitutions>().PeekRejectedAsync([100], Ct)));

        Assert.True(await InScope(sp => sp.GetRequiredService<ITrackSubstitutions>().RejectAsync(100, Ct)));
        var refused = await InScope(sp => sp.GetRequiredService<ITrackSubstitutions>().PeekRejectedAsync([100, 999], Ct));

        var line = Assert.Single(refused);
        Assert.Equal((100L, Replacement().DeezerTrackId, Muet.Artist, Muet.Title), (line.OriginalDeezerTrackId, line.ReplacementDeezerTrackId, line.OriginalArtist, line.OriginalTitle));
        Assert.Empty(await InScope(sp => sp.GetRequiredService<ITrackSubstitutions>().PeekRejectedAsync([], Ct)));
    }

    [Fact]
    public async Task UnRemplacant_NEstJamaisCherchePourLuiMeme_AucuneChaine()
    {
        _finder.Answer = new PlayableVersionLookup.Found(Replacement(200), InSeconds.Deezer.SubstitutionKind.CloseVersion);
        await ResolveAsync(Muet);
        var callsBefore = _finder.Calls;
        _finder.Answer = new PlayableVersionLookup.Found(Replacement(300), InSeconds.Deezer.SubstitutionKind.CloseVersion);

        // Le remplaçant 200 est lui-même vu muet : il n'a pas de remplaçant à son tour (le refus de 100 vers 200 le remettrait en jeu).
        Assert.False(await ResolveAsync(Muet with { OriginalDeezerTrackId = 200 }));
        await InScope(async sp =>
        {
            await sp.GetRequiredService<ITrackSubstitutions>().QueueAsync([Muet with { OriginalDeezerTrackId = 200 }], SubstitutionOrigin.HandMade, Ct);
            return 0;
        });

        Assert.Equal(callsBefore, _finder.Calls);
        Assert.Equal(1, await _app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.deezer_substitutions"));
    }

    [Fact]
    public async Task UnOriginal_NAQuUnRemplacementActif()
    {
        _finder.Answer = new PlayableVersionLookup.Found(Replacement(200), InSeconds.Deezer.SubstitutionKind.CloseVersion);
        await ResolveAsync(Muet);
        _finder.Answer = new PlayableVersionLookup.Found(Replacement(300), InSeconds.Deezer.SubstitutionKind.CloseVersion);

        Assert.False(await ResolveAsync(Muet));

        Assert.Equal(200, Assert.Single(await ApplyAsync(100)).Value.ReplacementDeezerTrackId);
    }

    [Fact]
    public async Task MettreEnFile_EnvoieLesTitresSansLigne_JamaisCeuxQuiEnOntUne()
    {
        _finder.Answer = new PlayableVersionLookup.Found(Replacement(), InSeconds.Deezer.SubstitutionKind.CloseVersion);
        await ResolveAsync(Muet);
        var callsBefore = _finder.Calls;

        var queued = await InScope(sp => sp.GetRequiredService<ITrackSubstitutions>().QueueAsync(
            [Muet, Muet with { OriginalDeezerTrackId = 101 }, Muet with { OriginalDeezerTrackId = 101 }], SubstitutionOrigin.SpotifyPlaylist, Ct));
        Assert.Equal(101, Assert.Single(queued).OriginalDeezerTrackId);

        // Le message part en arrière-plan : seul le titre sans ligne est cherché (le 100 en a une, le 101 est demandé deux fois et cherché une seule).
        for (var i = 0; i < 100 && await _app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.deezer_substitutions WHERE original_deezer_track_id = 101") == 0; i++)
            await Task.Delay(100, Ct);

        Assert.Equal(1, _finder.Calls - callsBefore);
        Assert.Equal(2, await _app.Api.ScalarAsync<short>("SELECT origin FROM catalogue.deezer_substitutions WHERE original_deezer_track_id = 101"));
    }

    [Fact]
    public async Task ApplyAsync_NeTientAJourLaLecture_QueUneFoisParJour()
    {
        _finder.Answer = new PlayableVersionLookup.Found(Replacement(), InSeconds.Deezer.SubstitutionKind.SameIsrc);
        await ResolveAsync(Muet);
        await _app.Api.ExecuteAsync("UPDATE catalogue.deezer_substitutions SET last_read_at = '2020-01-01T00:00:00Z'");

        await ApplyAsync(100);
        var first = await _app.Api.ScalarAsync<DateTime>("SELECT last_read_at FROM catalogue.deezer_substitutions");
        _app.Time.Advance(TimeSpan.FromHours(2));
        await ApplyAsync(100);
        var second = await _app.Api.ScalarAsync<DateTime>("SELECT last_read_at FROM catalogue.deezer_substitutions");

        Assert.True(first > new DateTime(2020, 1, 2, 0, 0, 0, DateTimeKind.Utc));
        Assert.Equal(first, second);
    }

    // Les dates en dur de ces tests sont lues contre l'horloge simulée de l'API (`CatalogueApi.Start`, le 5 octobre 2026), jamais contre l'horloge réelle : la purge
    // retire ce qui est plus vieux que 730 jours avant elle, soit avant le 5 octobre 2024. Aucun de ces tests ne vieillit avec la date du jour.
    [Fact]
    public async Task LaPurge_SupprimeLesActifsDormants_GardeLesRecentsEtLesRefuses()
    {
        await _app.Api.ExecuteAsync("""
            INSERT INTO catalogue.deezer_substitutions (original_deezer_track_id, original_artist, original_title, replacement_deezer_track_id, replacement_artist, replacement_title, kind, origin, status, created_at, last_read_at)
            VALUES
              (1, 'A', 'T', 11, 'A', 'T', 2, 1, 0, '2024-01-01', '2024-01-01'),
              (2, 'A', 'T', 12, 'A', 'T', 2, 1, 0, '2026-01-01', '2026-10-01'),
              (3, 'A', 'T', 13, 'A', 'T', 2, 1, 1, '2023-01-01', '2023-01-01')
            """);

        var purged = await InScope(sp => sp.GetRequiredService<IMessageBus>().InvokeAsync<int>(new PurgeDormantSubstitutions(), Ct));

        Assert.Equal(1, purged);
        Assert.Equal("2,3", await _app.Api.ScalarAsync<string>("SELECT string_agg(original_deezer_track_id::text, ',' ORDER BY original_deezer_track_id) FROM catalogue.deezer_substitutions"));
    }

    [Fact]
    public async Task UnTitreRefuseEntreLaMiseEnFileEtLeTraitement_NEstPlusCherche()
    {
        _finder.Answer = new PlayableVersionLookup.Found(Replacement(200), InSeconds.Deezer.SubstitutionKind.CloseVersion);
        await ResolveAsync(Muet);
        Assert.True(await InScope(sp => sp.GetRequiredService<ITrackSubstitutions>().RejectAsync(100, Ct)));
        var callsBefore = _finder.Calls;
        _finder.Answer = new PlayableVersionLookup.Found(Replacement(300), InSeconds.Deezer.SubstitutionKind.CloseVersion);

        var result = await InScope(sp => sp.GetRequiredService<SubstitutionResolver>().ResolveAsync([Muet, Muet], SubstitutionOrigin.HandMade, 100, SubstitutionResolver.MaxRunDuration, Ct));

        Assert.Equal((0, 0, 0), (result.Resolved, result.None, result.Left));
        Assert.Equal(callsBefore, _finder.Calls);
        Assert.Empty(await ApplyAsync(100));
    }

    [Fact]
    public async Task ParDefaut_UnRemplacementLuIlYADeuxMoisNEstPasPurge_LaConservationEstDeDeuxAns()
    {
        Assert.Equal(730, new SubstitutionOptions().EffectiveDormantDays);
        await _app.Api.ExecuteAsync("""
            INSERT INTO catalogue.deezer_substitutions (original_deezer_track_id, original_artist, original_title, replacement_deezer_track_id, replacement_artist, replacement_title, kind, origin, status, created_at, last_read_at)
            VALUES (1, 'A', 'T', 11, 'A', 'T', 2, 1, 0, '2025-01-01', '2025-01-01')
            """);

        var purged = await InScope(sp => sp.GetRequiredService<IMessageBus>().InvokeAsync<int>(new PurgeDormantSubstitutions(), Ct));

        Assert.Equal(0, purged);
    }

    [Fact]
    public async Task LaTacheDeNuit_PurgeLesDormants_EtLeDitDansSonCompteRendu()
    {
        await _app.Api.ExecuteAsync("""
            INSERT INTO catalogue.deezer_substitutions (original_deezer_track_id, original_artist, original_title, replacement_deezer_track_id, replacement_artist, replacement_title, kind, origin, status, created_at, last_read_at)
            VALUES (1, 'A', 'T', 11, 'A', 'T', 2, 1, 0, '2024-01-01', '2024-01-01')
            """);

        var report = await InScope(async sp =>
            (IDictionary<string, object?>)(await new PurgeSuggestionIndexJob(sp.GetRequiredService<IMessageBus>()).RunAsync(Ct))!);

        Assert.Equal(1, report["dormantSubstitutions"]);
        Assert.Equal(0, await _app.Api.ScalarAsync<long>("SELECT count(*) FROM catalogue.deezer_substitutions"));
    }

    [Theory]
    [InlineData("INSERT INTO catalogue.deezer_substitutions (original_deezer_track_id, original_artist, original_title, replacement_deezer_track_id, replacement_artist, replacement_title, kind, origin, status, created_at, last_read_at) VALUES (5, 'A', 'T', 5, 'A', 'T', 1, 1, 0, now(), now())")]
    [InlineData("INSERT INTO catalogue.deezer_substitutions (original_deezer_track_id, original_artist, original_title, replacement_deezer_track_id, replacement_artist, replacement_title, kind, origin, status, created_at, last_read_at) VALUES (5, 'A', 'T', 6, 'A', 'T', 3, 1, 0, now(), now())")]
    public async Task LaBaseRefuse_UnCoupleIncoherent(string sql) =>
        await Assert.ThrowsAnyAsync<Exception>(() => _app.Api.ExecuteAsync(sql));

    /// <summary>Un chercheur de version qui répond ce qu'on lui dit, sans Deezer.</summary>
    private sealed class ScriptedFinder : IPlayableVersionFinder
    {
        public PlayableVersionLookup Answer { get; set; } = new PlayableVersionLookup.NoneFound();

        public int Calls { get; private set; }

        /// <summary>À partir de cet appel (1 pour le premier), Deezer ne répond plus ; 0 : toujours <see cref="Answer"/>.</summary>
        public int UnavailableFromCall { get; set; }

        /// <summary>Ce qui se passe à chaque appel (le temps que prend une recherche).</summary>
        public Action? OnCall { get; set; }

        public Task<PlayableVersionLookup> FindAsync(PlayableVersionQuery original, CancellationToken ct = default)
        {
            Calls++;
            OnCall?.Invoke();
            if (UnavailableFromCall > 0 && Calls >= UnavailableFromCall)
                return Task.FromResult<PlayableVersionLookup>(new PlayableVersionLookup.Unavailable());
            return Task.FromResult(Answer);
        }
    }
}
