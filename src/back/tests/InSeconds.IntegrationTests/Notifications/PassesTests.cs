using Hangfire;
using InSeconds.Api.Infrastructure.Jobs;
using InSeconds.Api.Modules.Notifications;
using InSeconds.Api.Modules.Notifications.Application;
using InSeconds.Api.Modules.Notifications.Contracts;
using InSeconds.Api.Modules.Notifications.Domain;
using InSeconds.IntegrationTests.Jobs;
using Microsoft.Extensions.DependencyInjection;

namespace InSeconds.IntegrationTests.Notifications;

/// <summary>
/// Un passage de plus à 13 h, ajouté à la liste et à un mode : il ressort partout (planning, admin, relance) sans autre code. Le serveur
/// Hangfire tourne ici, pour de vraies exécutions (d'où <see cref="HangfireServerCollection"/>).
/// </summary>
[Collection(nameof(HangfireServerCollection))]
public class PassesTests(PostgresFixture postgres) : IAsyncLifetime
{
    private static readonly NotificationPass Noon = new("noon", 13, new("Midi", "Noon"));
    private static readonly NotificationPlan Plan = new([.. NotificationPasses.All, Noon]);

    private ApiFactory _api = null!;

    public async ValueTask InitializeAsync() => _api = new ApiFactory(await postgres.CreateDatabaseAsync(),
        services => services
            .AddSingleton(Plan)
            .AddScoped<INotificationSource, NoonSource>()
            .AddScheduledJob<SendNotificationsJob>(SendNotificationsJob.Id, Plan.Cron, timeZone: NotificationPlan.TimeZone),
        settings: new Dictionary<string, string> { ["Jobs:Server:Enabled"] = "true" });

    public ValueTask DisposeAsync() => _api.DisposeAsync();

    [Fact]
    public async Task UnPassageAjoute_RessortPartout()
    {
        var admin = _api.CreateClient(TestUser.Admin);

        var before = await RunsAsync(admin);

        Assert.Equal(["morning", "noon", "evening"], before.Passes.Select(pass => pass.Key));
        Assert.Equal(new LocalizedText("info", "news"), Assert.Single(before.Passes[1].Kinds));
        Assert.Contains(NotificationPlan.TimeZone.GetUtcOffset(before.NextRunAt!.Value) + before.NextRunAt.Value.TimeOfDay,
            Plan.Passes.Select(pass => TimeSpan.FromHours(pass.Hour)));
        // Aucune exécution connue : les trois sont dites manquées.
        Assert.All(before.Passes, pass => Assert.NotNull(pass.MissedAt));

        _api.Services.GetRequiredService<IBackgroundJobClient>().Enqueue<SendNotificationsJob>(job => job.RelaunchAsync("noon", CancellationToken.None));
        var after = await Waiting.UntilAsync(() => RunsAsync(admin), runs => runs.Runs is [{ State: "succeeded" }], "La relance n'a pas abouti.", Ct,
            timeout: TimeSpan.FromSeconds(30));

        var run = Assert.Single(after.Runs);
        Assert.Equal(("noon", "Midi", true, 0), (run.Pass, run.PassName!.Fr, run.Manual, run.Sent));
        Assert.Null(after.Passes[1].MissedAt);
    }

    [Fact]
    public async Task ChaqueSorteDeclaree_ViseUnPassageDeLaListe()
    {
        await using var scope = _api.Services.CreateAsyncScope();
        var types = scope.ServiceProvider.GetRequiredService<NotificationCatalogue>().Sources.SelectMany(source => source.Types).ToList();

        Assert.All(types, type => Assert.Contains(type.Pass, Plan.Passes));
        Assert.All(types, type => Assert.NotEmpty(type.Kinds));
        Assert.Equal(types.Count, types.DistinctBy(type => type.Key).Count());
    }

    private static async Task<AdminNotificationRunsResponse> RunsAsync(HttpClient admin) =>
        (await admin.GetFromJsonAsync<AdminNotificationRunsResponse>("/api/admin/notifications/runs", Ct))!;

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private sealed class NoonSource : INotificationSource
    {
        public IReadOnlyList<NotificationType> Types { get; } =
            [new("test.noon", Noon, [new("test.news", new("info", "news"), new("infos", "news"))])];

        public Task<IReadOnlyDictionary<Guid, NotificationMessage>> ComposeAsync(
            string typeKey, string language, IReadOnlyCollection<Guid> playerIds, CancellationToken ct) =>
            Task.FromResult<IReadOnlyDictionary<Guid, NotificationMessage>>(new Dictionary<Guid, NotificationMessage>());
    }
}
