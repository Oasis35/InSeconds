using InSeconds.Api.Modules.Live.Application;
using System.Net;
using System.Net.Http.Json;
using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Daily.Application;
using InSeconds.Api.Modules.Players.Application;
using InSeconds.Api.Testing.E2E;
using InSeconds.YouTube;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace InSeconds.IntegrationTests.Testing;

/// <summary>Seed réaliste (morceaux et défis), <c>reseed</c>, <c>generate-today</c> et <c>login-as-admin</c> de l'hôte de test.</summary>
public class E2eHostTests(PostgresFixture postgres) : IAsyncLifetime
{
    private TestingFactory _host = null!;

    public async ValueTask InitializeAsync() => _host = new TestingFactory(await postgres.CreateDatabaseAsync());

    public ValueTask DisposeAsync() => _host.DisposeAsync();

    [Fact]
    public async Task Seed_ReprendLesMorceauxReelsDuPool_DansLOrdreDuSeed()
    {
        var admin = await SeededAdminAsync();

        var tracks = await ListAsync(admin);

        Assert.Equal(55, tracks.Count);
        Assert.Equal(CatalogueSeed.PlayableCount, tracks.Count(t => t.PreviewStatus == "available"));
        Assert.Equal(CatalogueSeed.WithoutPreviewCount, tracks.Count(t => t.PreviewStatus == "missing" && t.DeezerTrackId >= 9_000_000_000));
        Assert.DoesNotContain(tracks, t => t.Artist.StartsWith("Artiste ", StringComparison.Ordinal));
        var daftPunk = tracks.Single(t => t.DeezerTrackId == 66609426);
        Assert.Equal(("Daft Punk", "Get Lucky"), (daftPunk.Artist, daftPunk.Title));
        Assert.Equal("\"Heroes\"", tracks.Single(t => t.DeezerTrackId == 461043312).Title);
        Assert.Contains("bc49adb87758e0c8c4e508a9c5cce85d", daftPunk.CoverUrl);
        Assert.All(tracks, t => Assert.NotNull(t.ReleaseYear));
        Assert.All(tracks, t => Assert.NotNull(t.Rank));
        // Insérés dans l'ordre du seed : l'identifiant suit l'index du seed.
        Assert.Equal(CatalogueSeed.Tracks.Select(t => t.DeezerTrackId), tracks.OrderBy(t => t.Id).Select(t => t.DeezerTrackId));
    }

    [Fact]
    public async Task Usage_DesMorceauxDuSeed_EstCeluiAttendu()
    {
        var admin = await SeededAdminAsync();
        var today = DateOnly.FromDateTime(DateTime.UtcNow);

        var tracks = await ListAsync(admin);

        var eminem = Of(tracks, "Eminem");
        Assert.Equal((today, 1, true), (eminem.Daily().LastUsedDate!.Value, eminem.Daily().UsageCount, eminem.Daily().InCurrentChallenge));
        var daft = Of(tracks, "Daft Punk");
        Assert.Equal((today.AddDays(-2), 1, false), (daft.Daily().LastUsedDate!.Value, daft.Daily().UsageCount, daft.Daily().InCurrentChallenge));
        Assert.Equal(today.AddDays(-1), Of(tracks, "Rihanna").Daily().LastUsedDate);
        var adele = Of(tracks, "Adele");
        // 50 morceaux jouables : 75 % du pool, 5 par défi, soit 7 jours de cooldown (date de déblocage : dernier usage + 8 jours).
        Assert.Equal((7, today.AddDays(-90), today.AddDays(-82)), (adele.Daily().UsageCount, adele.Daily().LastUsedDate!.Value, adele.Daily().UnlockDate!.Value));
        var nirvana = tracks.Single(t => t.DeezerTrackId == 13791930);
        Assert.Equal((3, today.AddDays(-22)), (nirvana.Daily().UsageCount, nirvana.Daily().UnlockDate!.Value));
        var michael = Of(tracks, "Michael Jackson");
        Assert.Equal((0, null, null, false), (michael.Daily().UsageCount, michael.Daily().LastUsedDate, michael.Daily().UnlockDate, michael.Daily().InCurrentChallenge));
        Assert.Equal(today.AddDays(3), Of(tracks, "Queen").Daily().UnlockDate);
        Assert.Equal(5, tracks.Count(t => t.Daily().InCurrentChallenge));
    }

    [Fact]
    public async Task Cooldown_ListeLesMorceauxTiresDepuisMoinsDeSeptJours_SelonLaTailleDuPool()
    {
        var admin = await SeededAdminAsync();
        var tracks = await ListAsync(admin);
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        using var scope = _host.Services.CreateScope();
        var usage = scope.ServiceProvider.GetRequiredService<IDailyTrackUsage>();
        var queen = Of(tracks, "Queen").Id;

        var inCooldown = await usage.GetTracksInCooldownAsync(today, Ct);

        // 50 morceaux jouables : 7 jours. Les 15 des défis et Queen (-5 j) ; ni Ed Sheeran (-15 j), ni Nirvana (-30 j), ni Adele
        // (-90 j), ni Michael Jackson (jamais utilisé).
        Assert.Equal(16, inCooldown.Count);
        Assert.Contains(Of(tracks, "Eminem").Id, inCooldown);
        Assert.Contains(queen, inCooldown);
        Assert.DoesNotContain(Of(tracks, "Ed Sheeran").Id, inCooldown);
        Assert.DoesNotContain(tracks.Single(t => t.DeezerTrackId == 13791930).Id, inCooldown);
        Assert.DoesNotContain(Of(tracks, "Adele").Id, inCooldown);
        Assert.DoesNotContain(Of(tracks, "Michael Jackson").Id, inCooldown);
        // Queen redevient tirable à sa date de déblocage (dans 3 jours), pas avant.
        Assert.Contains(queen, await usage.GetTracksInCooldownAsync(today.AddDays(2), Ct));
        Assert.DoesNotContain(queen, await usage.GetTracksInCooldownAsync(today.AddDays(3), Ct));
    }

    [Fact]
    public async Task MorceauUtilise_NePeutPasEtreSupprime_NiDesactiveSiDuJour_MaisSeRenomme()
    {
        var admin = await SeededAdminAsync();
        var eminem = Of(await ListAsync(admin), "Eminem");

        var delete = await admin.DeleteAsync($"/api/admin/catalogue/tracks/{eminem.Id}", Ct);
        await AssertProblemAsync(delete, HttpStatusCode.Conflict, "catalogue.track_in_use");

        var disable = await admin.PutAsJsonAsync($"/api/admin/catalogue/tracks/{eminem.Id}/disabled", new SetTrackDisabled(true), Ct);
        await AssertProblemAsync(disable, HttpStatusCode.Conflict, "catalogue.track_in_today_challenge");

        var rename = await admin.PatchAsJsonAsync($"/api/admin/catalogue/tracks/{eminem.Id}", new RenameTrack("Eminem", "Lose Yourself (Remaster)"), Ct);
        Assert.Equal(HttpStatusCode.OK, rename.StatusCode);
        Assert.Equal("Lose Yourself (Remaster)", Of(await ListAsync(admin), "Eminem").Title);

        // Un morceau jamais utilisé se supprime.
        var michael = Of(await ListAsync(admin), "Michael Jackson");
        Assert.Equal(HttpStatusCode.NoContent, (await admin.DeleteAsync($"/api/admin/catalogue/tracks/{michael.Id}", Ct)).StatusCode);
    }

    [Fact]
    public async Task Reset_VideLesDefis()
    {
        var admin = await SeededAdminAsync();
        var ids = (await ListAsync(admin)).Select(t => t.Id).ToList();
        using var scope = _host.Services.CreateScope();
        var usage = scope.ServiceProvider.GetRequiredService<IDailyTrackUsage>();
        Assert.NotEmpty(await usage.GetAsync(ids, Ct));

        await admin.PostAsync("/api/e2e/reset", null, Ct);

        Assert.Empty(await usage.GetAsync(ids, Ct));
        Assert.Empty(await usage.GetTracksInCooldownAsync(DateOnly.MaxValue, Ct));
    }

    [Fact]
    public async Task Reset_VideLesLecturesDeVideosEtLeQuotaDeRecherche()
    {
        var admin = await SeededAdminAsync();
        var gate = _host.Services.GetRequiredService<SearchQuotaGate>();
        gate.RecordSearch();
        gate.MarkExhausted();
        using (var scope = _host.Services.CreateScope())
        {
            var cache = scope.ServiceProvider.GetRequiredService<VideoDetailsCache>();
            cache.Prime([new VideoDetails("abcdefghijk", "t", "c", 1, 200, null, true)]);
        }

        await admin.PostAsync("/api/e2e/reset", null, Ct);

        Assert.False(gate.IsExhausted);
        Assert.Equal(0, gate.SearchesToday);
        using var after = _host.Services.CreateScope();
        // La lecture ne trouve plus rien en cache : elle redemande à YouTube (le faux n'a pas d'interception après la remise à zéro).
        var read = await after.ServiceProvider.GetRequiredService<VideoDetailsCache>().GetAsync(["abcdefghijk"], Ct);
        Assert.Equal("E2E Clip abcdefghijk", read.Videos["abcdefghijk"].Details.Title);
    }

    [Fact]
    public async Task LiveSettings_OuvreEtFermeLeLive()
    {
        var client = _host.CreateClient();
        var options = _host.Services.GetRequiredService<Microsoft.Extensions.Options.IOptionsMonitor<LiveOptions>>();
        Assert.False(options.CurrentValue.Enabled);

        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsJsonAsync("/api/e2e/live-settings", new LiveSettingsRequest(true, 3), Ct)).StatusCode);
        Assert.True(options.CurrentValue.Enabled);
        Assert.Equal(3, options.CurrentValue.PauseSeconds);

        await client.PostAsJsonAsync("/api/e2e/live-settings", new LiveSettingsRequest(false, LiveOptions.DefaultPauseSeconds), Ct);
        Assert.False(options.CurrentValue.Enabled);
    }

    [Fact]
    public async Task YoutubeSettings_OuvreEtFermeLesInterrupteurs_ResetNeLesTouchePas()
    {
        var client = _host.CreateClient();
        var options = _host.Services.GetRequiredService<Microsoft.Extensions.Options.IOptionsMonitor<ClipSearchOptions>>();
        Assert.False(options.CurrentValue.Enabled);

        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsJsonAsync("/api/e2e/youtube-settings", new YoutubeSettingsRequest(true, false), Ct)).StatusCode);
        Assert.True(options.CurrentValue.Enabled);
        Assert.False(options.CurrentValue.FindClipsEnabled);

        // Les réglages ne sont pas dans les schémas vidés par reset : le test qui les ouvre les referme.
        await client.PostAsync("/api/e2e/reset", null, Ct);
        Assert.True(options.CurrentValue.Enabled);
        await client.PostAsJsonAsync("/api/e2e/youtube-settings", new YoutubeSettingsRequest(false, false), Ct);
        Assert.False(options.CurrentValue.Enabled);
    }

    [Theory]
    [InlineData(6_000_001, 1)]
    [InlineData(6_100_001, 2)]
    [InlineData(6_200_001, 0)]
    public async Task FauxYouTube_UneRechercheDUnMorceauE2E_DonneTrouveAmbiguOuIntrouvableSelonSonNumero(long deezerId, int videos)
    {
        var search = _host.Services.GetRequiredService<IVideoSearch>();

        var lookup = await search.SearchAsync($"E2E Artist E2E Track {deezerId}", Ct);

        Assert.Equal(videos, Assert.IsType<VideoSearchLookup.Found>(lookup).VideoIds.Count);
    }

    [Fact]
    public async Task Reseed_RemetToutAZero_PuisSeedeLePool_Idempotent()
    {
        var client = _host.CreateClient();
        await client.PostAsync("/api/e2e/seed-catalogue", null, Ct);
        await client.PostAsync("/api/players/guest", null, Ct);

        var first = await client.PostAsync("/api/e2e/reseed", null, Ct);
        var second = await client.PostAsync("/api/e2e/reseed", null, Ct);

        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        Assert.Equal(55, (await first.Content.ReadFromJsonAsync<SeedResponse>(Ct))!.Added);
        Assert.Equal(55, (await second.Content.ReadFromJsonAsync<SeedResponse>(Ct))!.Added);
        var tracks = await ListAsync(await LoggedAdminAsync());
        Assert.Equal(55, tracks.Count);
        Assert.Equal(5, tracks.Count(t => t.Daily().InCurrentChallenge));
    }

    [Fact]
    public async Task GenerateToday_LeSeedADejaUnDefiDuJour_NeLeRegenerePas()
    {
        var admin = await SeededAdminAsync();

        var response = await admin.PostAsync("/api/e2e/generate-today", null, Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(new GenerateTodayResponse(false, 5), await response.Content.ReadFromJsonAsync<GenerateTodayResponse>(Ct));
    }

    [Fact]
    public async Task GenerateToday_SansDefi_GenereCeluiDuJour_HorsCooldown()
    {
        var admin = await SeededAdminAsync();
        var before = await ListAsync(admin);
        var todayDate = DateOnly.FromDateTime(DateTime.UtcNow);
        // Le cooldown du pool de test : 50 jouables × 75 % ÷ 5 = 7 jours. Tirés pendant ce cooldown, avant aujourd'hui : le défi d'aujourd'hui
        // n'en reprend aucun (un morceau tiré il y a 15 ou 30 jours est de nouveau tirable, le test ne doit pas dépendre du tirage du jour).
        var cooldownDays = InSeconds.Api.Modules.Daily.Domain.TrackCooldown.Days(CatalogueSeed.PlayableCount, 75, 5);
        var excludedFrom = InSeconds.Api.Modules.Daily.Domain.TrackCooldown.ExcludedFrom(todayDate, cooldownDays);
        var cooling = before.Where(t => t.Daily().LastUsedDate is { } d && d < todayDate && d >= excludedFrom).Select(t => t.Id).ToHashSet();
        using (var scope = _host.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<InSeconds.Api.Infrastructure.Persistence.InSecondsDbContext>();
            await db.Database.ExecuteSqlRawAsync("DELETE FROM daily.challenges WHERE date = current_date", Ct);
        }

        var response = await admin.PostAsync("/api/e2e/generate-today", null, Ct);

        Assert.Equal(new GenerateTodayResponse(true, 5), await response.Content.ReadFromJsonAsync<GenerateTodayResponse>(Ct));
        var today = (await ListAsync(admin)).Where(t => t.Daily().InCurrentChallenge).ToList();
        Assert.Equal(5, today.Count);
        Assert.Equal(7, cooldownDays);
        // Avant-hier et hier (10 morceaux), et celui d'il y a 5 jours.
        Assert.Equal(11, cooling.Count);
        Assert.Empty(today.Select(t => t.Id).Intersect(cooling));
        Assert.All(today, t => Assert.Equal(todayDate, t.Daily().LastUsedDate));
    }

    [Fact]
    public async Task GenerateToday_PoolVide_422PoolInsuffisant()
    {
        var admin = await LoggedAdminAsync();
        await admin.PostAsync("/api/e2e/reset", null, Ct);
        await admin.PostAsync("/api/e2e/login-as-admin", null, Ct);

        var response = await admin.PostAsync("/api/e2e/generate-today", null, Ct);

        Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
        Assert.Contains("admin.pool_insufficient", await response.Content.ReadAsStringAsync(Ct));
    }

    [Fact]
    public async Task DeleteChallenge_RetireLeDefiDuJour_LePoolResteEtLeDefiRenaitAuPremierJoueur()
    {
        var admin = await SeededAdminAsync();

        Assert.Equal(HttpStatusCode.OK, (await admin.PostAsync("/api/e2e/delete-challenge", null, Ct)).StatusCode);

        Assert.Equal(55, (await ListAsync(admin)).Count);
        var today = await admin.GetFromJsonAsync<Dictionary<string, object>>("/api/daily/today", Ct);
        Assert.Equal("no_challenge", today!["state"]?.ToString());
        // Le démarrage d'une partie régénère le défi à la volée (secours de la tâche de minuit).
        var player = _host.CreateClient();
        await player.PostAsync("/api/players/guest", null, Ct);
        Assert.Equal(HttpStatusCode.OK, (await player.PostAsync("/api/daily/sessions", null, Ct)).StatusCode);
        Assert.Equal("can_start", (await _host.CreateClient().GetFromJsonAsync<Dictionary<string, object>>("/api/daily/today", Ct))!["state"]?.ToString());
    }

    [Fact]
    public async Task SetStreak_PoseLEtatBrutDeLaSerie_JoueurInconnu404()
    {
        var player = _host.CreateClient();
        var me = await (await player.PostAsync("/api/players/guest", null, Ct)).Content.ReadFromJsonAsync<GuestCreated>(Ct);

        var posed = await player.PostAsJsonAsync("/api/e2e/set-streak", new SetStreakRequest(me!.PlayerId, 12, 1, 2), Ct);
        // Un second appel remplace l'état (rejouable).
        var replaced = await player.PostAsJsonAsync("/api/e2e/set-streak", new SetStreakRequest(me.PlayerId, 3, null, 0), Ct);
        var unknown = await player.PostAsJsonAsync("/api/e2e/set-streak", new SetStreakRequest(Guid.NewGuid(), 1, 1, 0), Ct);

        Assert.Equal(HttpStatusCode.OK, posed.StatusCode);
        Assert.Equal(HttpStatusCode.OK, replaced.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, unknown.StatusCode);
        using var scope = _host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<InSeconds.Api.Infrastructure.Persistence.InSecondsDbContext>();
        var rows = await db.Database.SqlQueryRaw<int>("SELECT current_streak AS \"Value\" FROM daily.streaks").ToListAsync(Ct);
        Assert.Equal([3], rows);
    }

    [Fact]
    public async Task LoginAsAdmin_ConnecteUnCompteAdmin_RejouableSansDoublon()
    {
        var client = _host.CreateClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/admin/me", Ct)).StatusCode);

        var login = await client.PostAsync("/api/e2e/login-as-admin", null, Ct);

        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/admin/me", Ct)).StatusCode);
        var me = await client.GetFromJsonAsync<PlayerMeResponse>("/api/players/me", Ct);
        Assert.Equal((E2EEndpoints.AdminEmail, E2EEndpoints.AdminPseudo, false, true), (me!.Email, me.Pseudo, me.IsGuest, me.IsAdmin));

        // Une seconde connexion (autre navigateur) retrouve le même compte, toujours admin.
        var other = _host.CreateClient();
        Assert.Equal(HttpStatusCode.OK, (await other.PostAsync("/api/e2e/login-as-admin", null, Ct)).StatusCode);
        Assert.Equal(me.PlayerId, (await other.GetFromJsonAsync<PlayerMeResponse>("/api/players/me", Ct))!.PlayerId);
        Assert.Equal(HttpStatusCode.OK, (await other.GetAsync("/api/admin/me", Ct)).StatusCode);
    }

    [Fact]
    public async Task LoginAsAdmin_NavigateurDejaInvite_DevientAdmin()
    {
        var client = _host.CreateClient();
        await client.PostAsync("/api/players/guest", null, Ct);

        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync("/api/e2e/login-as-admin", null, Ct)).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/admin/me", Ct)).StatusCode);
    }

    [Fact]
    public async Task Throw_LeveUneExceptionNonGeree_500AvecUnCodeDErreurLisible()
    {
        var response = await _host.CreateClient().GetAsync("/api/e2e/throw", Ct);

        // Le gestionnaire d'erreurs de l'API rend un ProblemDetails avec le traceId (32 caractères hexadécimaux) : le code d'erreur de l'écran d'erreur.
        Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<Microsoft.AspNetCore.Mvc.ProblemDetails>(Ct);
        Assert.Matches("^[0-9a-f]{32}$", problem!.Extensions["traceId"]?.ToString());
        Assert.DoesNotContain("e2e/throw", problem.Detail ?? "", StringComparison.Ordinal);
    }

    private async Task<HttpClient> LoggedAdminAsync()
    {
        var client = _host.CreateClient();
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync("/api/e2e/login-as-admin", null, Ct)).StatusCode);
        return client;
    }

    private async Task<HttpClient> SeededAdminAsync()
    {
        var client = await LoggedAdminAsync();
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync("/api/e2e/reseed", null, Ct)).StatusCode);
        // Le reseed vide aussi les comptes : on se reconnecte.
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync("/api/e2e/login-as-admin", null, Ct)).StatusCode);
        return client;
    }

    private static async Task<List<TrackListItem>> ListAsync(HttpClient admin) =>
        (await admin.GetFromJsonAsync<List<TrackListItem>>("/api/admin/catalogue/tracks", Ct))!;

    private static TrackListItem Of(IEnumerable<TrackListItem> tracks, string artist) => tracks.First(t => t.Artist == artist);

    private static async Task AssertProblemAsync(HttpResponseMessage response, HttpStatusCode status, string code)
    {
        Assert.Equal(status, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<Microsoft.AspNetCore.Mvc.ProblemDetails>(Ct);
        Assert.Equal(code, problem!.Extensions["code"]?.ToString());
    }

    private sealed record GuestCreated(Guid PlayerId);

    private static CancellationToken Ct => TestContext.Current.CancellationToken;
}
