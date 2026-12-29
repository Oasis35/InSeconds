using System.Buffers.Text;
using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text.Json;
using InSeconds.Api.Modules.Daily.Application;
using InSeconds.Api.Modules.Notifications;
using InSeconds.Api.Modules.Notifications.Application;
using InSeconds.Api.Modules.Players.Application;
using InSeconds.IntegrationTests.Players;
using InSeconds.IntegrationTests;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Time.Testing;

namespace InSeconds.IntegrationTests.Notifications;

/// <summary>La tâche <c>notifications-send</c> : qui reçoit le rappel du matin, une seule fois.</summary>
public class SendingTests(PostgresFixture postgres) : IAsyncLifetime
{
    /// <summary>9 h à Paris, un jour d'hiver.</summary>
    private static readonly DateTimeOffset NineInParis = new(2027, 1, 15, 8, 0, 0, TimeSpan.Zero);

    private readonly FakePushSender _push = new();
    private readonly FakeTimeProvider _time = new(NineInParis);
    private MagicLinkApi _app = null!;
    private int _players;

    public async ValueTask InitializeAsync()
    {
        _app = MagicLinkApi.Create(await postgres.CreateDatabaseAsync(), recordGrants: false, configureServices: services =>
        {
            services.AddSingleton<TimeProvider>(_time);
            services.RemoveAll<IPushSender>();
            services.AddSingleton<IPushSender>(_push);
        });
        _ = _app.Api.Server;
        await _app.Api.ExecuteAsync("INSERT INTO daily.challenges (id, date, seed) VALUES (1, '2027-01-15', 1)");
    }

    public ValueTask DisposeAsync() => _app.DisposeAsync();

    private async Task<Guid> SubscriberAsync(string endpoint, string language = "fr")
    {
        var name = $"Joueur{++_players}";
        var device = await _app.SignInDeviceAsync($"{name.ToLowerInvariant()}@example.com", name);
        var response = await device.Client.PutAsJsonAsync("/api/notifications/subscription", new SaveSubscription(
            $"https://fcm.googleapis.com/send/{endpoint}", Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(65)),
            Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(16)), language, true), Ct);
        response.EnsureSuccessStatusCode();
        return device.PlayerId;
    }

    private async Task<NotificationsRun> RunAsync()
    {
        await using var scope = _app.Api.Services.CreateAsyncScope();
        return (NotificationsRun)(await scope.ServiceProvider.GetRequiredService<SendNotificationsJob>().RunAsync(Ct))!;
    }

    [Fact]
    public async Task LeMatin_CeuxQuiNOntPasJoueSontPrevenus_UneSeuleFois()
    {
        await SubscriberAsync("fr");
        await SubscriberAsync("en", "en");
        var played = await SubscriberAsync("joue");
        await _app.Api.ExecuteAsync(
            $"INSERT INTO daily.sessions (id, player_id, challenge_id, status, started_at, total_score, total_listened_seconds, freezes_used, freeze_earned) VALUES (1, '{played}', 1, 0, now(), 0, 0, 0, false)");

        Assert.Equal(new NotificationsRun(2, 0, 0), await RunAsync());
        Assert.Equal(new NotificationsRun(0, 0, 0), await RunAsync());

        Assert.Equal(["Le défi du jour est là", "Today's challenge is up"], _push.Sent.Select(Title).Order(StringComparer.Ordinal));
    }

    [Fact]
    public async Task LeMatin_UnInviteEstPrevenu()
    {
        var browser = _app.Browser();
        (await browser.PostAsJsonAsync("/api/players/guest", new { }, Ct)).EnsureSuccessStatusCode();
        (await browser.PutAsJsonAsync("/api/notifications/subscription", new SaveSubscription(
            "https://fcm.googleapis.com/send/invite", Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(65)),
            Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(16)), "fr", true), Ct)).EnsureSuccessStatusCode();

        Assert.Equal(new NotificationsRun(1, 0, 0), await RunAsync());
    }

    [Fact]
    public async Task UnAbonnementDisparu_EstSupprime_UnePanneLeGarde()
    {
        await SubscriberAsync("parti");
        await SubscriberAsync("panne");
        await SubscriberAsync("ok");
        _push.Results["parti"] = PushResult.Gone;
        _push.Results["panne"] = PushResult.Failed;

        Assert.Equal(new NotificationsRun(1, 1, 1), await RunAsync());

        Assert.Equal(2, await _app.Api.ScalarAsync<long>("SELECT count(*) FROM notifications.subscriptions"));
        Assert.Equal(1, await _app.Api.ScalarAsync<long>("SELECT count(*) FROM notifications.deliveries"));
    }

    [Fact]
    public async Task SansDefiAujourdHui_OuHorsCreneau_RienNePart()
    {
        await SubscriberAsync("a");

        _time.AdjustTime(NineInParis.AddHours(-6));
        Assert.Equal(new NotificationsRun(0, 0, 0), await RunAsync());
        _time.SetUtcNow(NineInParis.AddDays(1));
        Assert.Equal(new NotificationsRun(0, 0, 0), await RunAsync());

        Assert.Empty(_push.Sent);
    }

    [Fact]
    public async Task LeSoir_SeuleUneSerieSansGelPasEncoreJoueeEstPrevenue()
    {
        var atRisk = await SubscriberAsync("risque");
        var covered = await SubscriberAsync("gel");
        var small = await SubscriberAsync("courte");
        var played = await SubscriberAsync("joue");
        await StreakAsync(atRisk, 4, 0);
        await StreakAsync(covered, 9, 1);
        await StreakAsync(small, 2, 0);
        await StreakAsync(played, 5, 0);
        await _app.Api.ExecuteAsync(
            $"INSERT INTO daily.sessions (id, player_id, challenge_id, status, started_at, total_score, total_listened_seconds, freezes_used, freeze_earned) VALUES (1, '{played}', 1, 1, now(), 0, 0, 0, false)");

        _time.SetUtcNow(NineInParis.AddHours(11));
        Assert.Equal(new NotificationsRun(1, 0, 0), await RunAsync());

        Assert.Equal("Ta série de 4 jours est en danger", Title(Assert.Single(_push.Sent)));
    }

    [Fact]
    public async Task LeMatin_UnGelQuiTientLaSerie_ChangeLeRappel()
    {
        var held = await SubscriberAsync("gel");
        await StreakAsync(held, 23, 1, "2027-01-13");

        Assert.Equal(new NotificationsRun(1, 0, 0), await RunAsync());

        Assert.Equal("Un gel protège ta série de 23 jours", Title(Assert.Single(_push.Sent)));
    }

    [Fact]
    public async Task LeSoir_GelEngage_EnDanger_EtJalonAPortee()
    {
        var lastChance = await SubscriberAsync("gel");
        var milestone = await SubscriberAsync("jalon");
        await StreakAsync(lastChance, 9, 1, "2027-01-13");
        await StreakAsync(milestone, 29, 2);

        _time.SetUtcNow(NineInParis.AddHours(11));
        Assert.Equal(new NotificationsRun(2, 0, 0), await RunAsync());

        Assert.Equal(["Ce soir ta série passe à 30 jours", "Ta série de 9 jours est en danger"], _push.Sent.Select(Title).Order(StringComparer.Ordinal));
    }

    [Fact]
    public async Task LeLundi_LeResultatDuGroupeRemplaceLeRappel()
    {
        var alice = await SubscriberAsync("alice");
        var bob = await SubscriberAsync("bob");
        await SubscriberAsync("sans-groupe");
        await _app.Api.ExecuteAsync($"""
            INSERT INTO social.groups (id, name, invite_code, owner_id, created_at) OVERRIDING SYSTEM VALUE VALUES (1, 'Les potes', 'ABCDEFGH', '{alice}', now());
            INSERT INTO social.group_members (group_id, player_id, joined_at) VALUES (1, '{alice}', now()), (1, '{bob}', now());
            INSERT INTO daily.challenges (id, date, seed) VALUES (2, '2027-01-17', 2), (3, '2027-01-18', 3);
            INSERT INTO daily.sessions (id, player_id, challenge_id, status, started_at, total_score, total_listened_seconds, freezes_used, freeze_earned)
            VALUES (1, '{alice}', 2, 1, now(), 900, 0, 0, false), (2, '{bob}', 2, 1, now(), 500, 0, 0, false);
            """);

        // Lundi 18 janvier 2027, 9 h à Paris.
        _time.SetUtcNow(NineInParis.AddDays(3));
        Assert.Equal(new NotificationsRun(3, 0, 0), await RunAsync());

        var titles = _push.Sent.Select(Title).Order(StringComparer.Ordinal).ToList();
        Assert.Equal(["Joueur1 gagne la semaine", "Le défi du jour est là", "Tu gagnes la semaine"], titles);

        // La cloche dit la même chose, à ceux qui n'ont pas activé les notifications aussi.
        var other = await _app.SignInDeviceAsync("joueur2@example.com");
        var week = await other.Client.GetFromJsonAsync<GroupWeekResponse>("/api/daily/group-week", Ct);
        Assert.Equal(new DateOnly(2027, 1, 11), week!.WeekStart);
        var line = Assert.Single(week.Groups);
        Assert.Equal(("Les potes", 2, false), (line.Group, line.Rank, line.Tied));
        Assert.Equal(["Joueur1"], line.Winners);
    }

    [Fact]
    public async Task LAdmin_EnvoieUnEssai_PuisReinitialise()
    {
        var player = await SubscriberAsync("a");
        await SubscriberAsync("autre");
        var admin = _app.Api.CreateClient(TestUser.Admin);

        var sent = await admin.PostAsync($"/api/admin/notifications/{player}/test", null, Ct);
        sent.EnsureSuccessStatusCode();
        Assert.Equal("sent", Assert.Single((await sent.Content.ReadFromJsonAsync<AdminTestResponse>(Ct))!.Results).Outcome);
        Assert.Equal("Essai InSeconds", Title(Assert.Single(_push.Sent)));
        // Un essai ne compte pas dans les envois du jour.
        Assert.Equal(0, await _app.Api.ScalarAsync<long>("SELECT count(*) FROM notifications.deliveries"));

        _push.Results["autre"] = PushResult.Gone;
        var other = await _app.Api.ScalarAsync<Guid>($"SELECT player_id FROM notifications.subscriptions WHERE player_id <> '{player}'");
        (await admin.PostAsync($"/api/admin/notifications/{other}/test", null, Ct)).EnsureSuccessStatusCode();
        Assert.Equal(1, await _app.Api.ScalarAsync<long>("SELECT count(*) FROM notifications.subscriptions"));
        await SubscriberAsync("troisieme");

        (await admin.DeleteAsync($"/api/admin/notifications/{player}", Ct)).EnsureSuccessStatusCode();

        Assert.Equal(0, await _app.Api.ScalarAsync<long>($"SELECT count(*) FROM notifications.subscriptions WHERE player_id = '{player}'"));
        Assert.Equal(1, await _app.Api.ScalarAsync<long>("SELECT count(*) FROM notifications.subscriptions"));
    }

    /// <summary>Une série dont le dernier défi est, sauf mention, celui de la veille.</summary>
    private Task StreakAsync(Guid playerId, int days, int freezes, string lastPlayed = "2027-01-14") => _app.Api.ExecuteAsync(
        $"INSERT INTO daily.streaks (player_id, current_streak, best_streak, last_played_date, freezes) VALUES ('{playerId}', {days}, {days}, '{lastPlayed}', {freezes}) ON CONFLICT (player_id) DO UPDATE SET current_streak = {days}, last_played_date = '{lastPlayed}', freezes = {freezes}");

    private static string Title(string payload) =>
        JsonDocument.Parse(payload).RootElement.GetProperty("notification").GetProperty("title").GetString()!;

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private sealed class FakePushSender : IPushSender
    {
        private readonly ConcurrentQueue<string> _sent = new();

        /// <summary>L'issue imposée à l'abonnement dont l'adresse finit ainsi ; sinon, envoyé.</summary>
        public ConcurrentDictionary<string, PushResult> Results { get; } = new();

        public IReadOnlyCollection<string> Sent => _sent;

        public Task<PushResult> SendAsync(PushTarget target, string payload, VapidSecrets keys, TimeSpan timeToLive, CancellationToken ct)
        {
            var result = Results.GetValueOrDefault(target.Endpoint.Split('/')[^1], PushResult.Sent);
            if (result == PushResult.Sent)
                _sent.Enqueue(payload);
            return Task.FromResult(result);
        }
    }
}
