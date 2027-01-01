using Hangfire;
using Hangfire.Common;
using Hangfire.States;
using InSeconds.Api.Infrastructure.Jobs;
using InSeconds.Api.Modules.Notifications;
using InSeconds.Api.Modules.Notifications.Application;
using InSeconds.Api.Modules.Notifications.Contracts;
using InSeconds.Api.Modules.Notifications.Domain;
using InSeconds.IntegrationTests.Jobs;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;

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

    /// <summary>
    /// Midi le jour même : de 23 h à 5 h à Paris, une relance échoue. La date reste celle d'aujourd'hui, Hangfire datant ses exécutions
    /// à l'heure réelle et l'admin ne lisant que les dernières.
    /// </summary>
    private readonly FakeTimeProvider _time = new(new DateTimeOffset(DateTime.UtcNow.Date.AddHours(12), TimeSpan.Zero));

    private ApiFactory _api = null!;

    public async ValueTask InitializeAsync() => _api = new ApiFactory(await postgres.CreateDatabaseAsync(),
        services => services
            .AddSingleton<TimeProvider>(_time)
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
        // Un passage qui n'a jamais tourné n'est pas manqué.
        Assert.All(before.Passes, pass => Assert.Null(pass.MissedAt));

        _api.Services.GetRequiredService<IBackgroundJobClient>().Enqueue<SendNotificationsJob>(job => job.RelaunchAsync("noon", CancellationToken.None));
        var after = await Waiting.UntilAsync(() => RunsAsync(admin), runs => runs.Runs is [{ State: "succeeded" }], "La relance n'a pas abouti.", Ct,
            timeout: TimeSpan.FromSeconds(30));

        var run = Assert.Single(after.Runs);
        Assert.Equal(("noon", "Midi", true, 0), (run.Pass, run.PassName!.Fr, run.Manual, run.Sent));
    }

    [Fact]
    public async Task LesTotaux_SontAccordes_EtUnAncienCompteRenduResteLisible()
    {
        var jobs = _api.Services.GetRequiredService<IBackgroundJobClient>();
        var relaunch = Job.FromExpression<SendNotificationsJob>(job => job.RelaunchAsync("noon", CancellationToken.None));
        jobs.Create(relaunch, new SucceededState(new NotificationsRun(2, 1, 0, "noon", new() { ["test.news"] = 2 }), 0, 0));
        jobs.Create(relaunch, new SucceededState(new NotificationsRun(3, 0, 1), 0, 0));
        // Lancée quand rien ne part : aucun passage n'a eu lieu.
        jobs.Create(relaunch, new SucceededState(new NotificationsRun(0, 0, 0, Kinds: []), 0, 0));

        var runs = (await RunsAsync(_api.CreateClient(TestUser.Admin))).Runs;

        var counted = Assert.Single(runs, run => run.Sent == 2);
        Assert.Equal(new AdminNotificationCount(new("infos", "news"), 2), Assert.Single(counted.Kinds));
        var old = Assert.Single(runs, run => run.Sent == 3);
        Assert.Equal(("noon", 1), (old.Pass, old.Failed));
        Assert.Empty(old.Kinds);
        Assert.Null(Assert.Single(runs, run => run.Sent == 0).Pass);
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
