using Hangfire;
using Hangfire.Storage;
using InSeconds.Api.Infrastructure.Jobs;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;

namespace InSeconds.IntegrationTests.Jobs;

public class ScheduledJobsTests(PostgresFixture postgres)
{
    /// <summary>
    /// Les tâches récurrentes de l'API et leur cron par défaut (tableau « Tâches planifiées » du CLAUDE.md racine).
    /// Chaque module ajoute ici les siennes.
    /// </summary>
    private static readonly Dictionary<string, string> ExpectedJobs = new()
    {
        ["catalogue-refresh"] = "0 23 * * *",
        ["catalogue-purge-suggestion-index"] = "30 3 * * *",
        ["catalogue-youtube-clips"] = "15 8 * * *",
        ["daily-close-day"] = "5 0 * * *",
        ["daily-generate-challenge"] = "0 0 * * *",
        ["live-purge-answers"] = "45 3 * * *",
        ["notifications-send"] = "0 9,20 * * *",
        ["players-purge-expired-tokens"] = "35 3 * * *",
        ["playlists-purge-challenges"] = "40 3 * * *",
    };

    [Fact]
    public async Task LApi_DeclareExactementLesTachesPlanifiees()
    {
        await using var api = new ApiFactory(await postgres.CreateDatabaseAsync());

        var declared = api.Services.GetServices<ScheduledJobDefinition>()
            .ToDictionary(definition => definition.Id, definition => definition.DefaultCron);

        Assert.Equal(ExpectedJobs.OrderBy(j => j.Key), declared.OrderBy(j => j.Key));
        Assert.Equal(ExpectedJobs.Keys.Order(), RecurringJobs(api).Select(job => job.Id).Order());
    }

    [Fact]
    public async Task ToutesLesTachesPlanifiees_SignalentHealthchecks()
    {
        await using var api = new ApiFactory(await postgres.CreateDatabaseAsync());

        var silent = api.Services.GetServices<ScheduledJobDefinition>().Where(definition => !definition.SignalHealthchecks).Select(definition => definition.Id);

        Assert.Empty(silent);
    }

    [Fact]
    public async Task TacheDeclaree_EnregistreeEnUtc_AvecLeCronDeLaConfiguration()
    {
        await using var api = new ApiFactory(await postgres.CreateDatabaseAsync(),
            services => services
                .AddScheduledJob<SucceedingJob>("test-nightly", "0 4 * * *")
                .AddScheduledJob<FailingJob>("test-paused", "0 5 * * *"),
            settings: new Dictionary<string, string> { ["Jobs:test-paused:Cron"] = Cron.Never() });

        var jobs = RecurringJobs(api).ToDictionary(job => job.Id);

        Assert.Equal("0 4 * * *", jobs["test-nightly"].Cron);
        Assert.Equal(Cron.Never(), jobs["test-paused"].Cron);
        // Seul le rappel suit l'heure du joueur, celle de Paris.
        Assert.All(jobs.Values, job => Assert.Equal(job.Id == "notifications-send" ? "Europe/Paris" : TimeZoneInfo.Utc.Id, job.TimeZoneId));
    }

    [Fact]
    public async Task TacheQuiNEstPlusDeclaree_EstRetireeAuDemarrage()
    {
        var connectionString = await postgres.CreateDatabaseAsync();
        await using (var before = new ApiFactory(connectionString,
                         services => services.AddScheduledJob<SucceedingJob>("test-removed", "0 4 * * *")))
        {
            Assert.Contains(RecurringJobs(before), job => job.Id == "test-removed");
        }

        await using var after = new ApiFactory(connectionString);

        Assert.DoesNotContain(RecurringJobs(after), job => job.Id == "test-removed");
    }

    [Fact]
    public async Task EnStaging_CatalogueRefreshEnPause_AutresTachesDecaleesDe30MinSurLaProd()
    {
        // Piège 16 : le staging partage l'IP de la prod, donc le quota Deezer. Les autres tâches tournent 30 min après
        // celles de la prod (même VPS, même base PostgreSQL : jamais en même temps), dans le même ordre.
        await using var staging = new ApiFactory(await postgres.CreateDatabaseAsync(), environment: Environments.Staging,
            settings: TestCertificate.StagingSettings());

        var jobs = RecurringJobs(staging).ToDictionary(job => job.Id);

        Assert.Equal(Cron.Never(), jobs["catalogue-refresh"].Cron);
        Assert.Equal(Cron.Never(), jobs["catalogue-youtube-clips"].Cron);
        Assert.Equal("0 4 * * *", jobs["catalogue-purge-suggestion-index"].Cron);
        Assert.Equal("5 4 * * *", jobs["players-purge-expired-tokens"].Cron);
        Assert.Equal("10 4 * * *", jobs["playlists-purge-challenges"].Cron);
        Assert.Equal("15 4 * * *", jobs["live-purge-answers"].Cron);
        // La génération du défi n'appelle pas Deezer : elle tourne aussi sur le staging. Entre minuit et 0 h 30, le premier
        // « Commencer » génère le défi à la volée.
        Assert.Equal("30 0 * * *", jobs["daily-generate-challenge"].Cron);
        Assert.Equal("35 0 * * *", jobs["daily-close-day"].Cron);
        // Seule la minute est écrite pour le staging : les heures suivent la liste des passages.
        Assert.Equal("30 9,20 * * *", jobs["notifications-send"].Cron);
    }

    [Fact]
    public async Task PlusieursApiDansLeMemeProcessus_NEmpilentPasLeFiltreDeTrace()
    {
        // Les filtres de Hangfire sont globaux au processus : un par API de test ferait déborder la pile du
        // serveur de tâches quand beaucoup d'API ont été créées avant.
        await using var first = new ApiFactory(await postgres.CreateDatabaseAsync());
        await using var second = new ApiFactory(await postgres.CreateDatabaseAsync());
        _ = first.Services;
        _ = second.Services;

        Assert.Single(GlobalJobFilters.Filters, filter => filter.Instance is JobTracingFilter);
    }

    private static List<RecurringJobDto> RecurringJobs(ApiFactory api)
    {
        using var connection = api.Services.GetRequiredService<JobStorage>().GetConnection();
        return connection.GetRecurringJobs();
    }
}
