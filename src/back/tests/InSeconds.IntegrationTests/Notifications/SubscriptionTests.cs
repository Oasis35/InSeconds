using System.Buffers.Text;
using System.Net;
using System.Security.Cryptography;
using System.Text.Json;
using InSeconds.Api.Modules.Notifications.Application;
using InSeconds.Api.Modules.Players.Application;
using InSeconds.IntegrationTests.Players;
using Microsoft.Extensions.DependencyInjection;

namespace InSeconds.IntegrationTests.Notifications;

/// <summary>Les abonnements par HTTP, avec de vrais cookies : ouverts à tout joueur, invité compris, un par appareil, effacés avec le joueur.</summary>
public class SubscriptionTests(PostgresFixture postgres) : IAsyncLifetime
{
    private MagicLinkApi _app = null!;
    private int _players;

    public async ValueTask InitializeAsync()
    {
        _app = MagicLinkApi.Create(await postgres.CreateDatabaseAsync(), recordGrants: false);
        _ = _app.Api.Server;
    }

    public ValueTask DisposeAsync() => _app.DisposeAsync();

    /// <summary>Un compte connecté avec son vrai cookie (les droits suivent l'appareil, comme en production).</summary>
    private async Task<Gamer> NewPlayerAsync()
    {
        var name = $"Joueur{++_players}";
        var device = await _app.SignInDeviceAsync($"{name.ToLowerInvariant()}@example.com", name);
        return new Gamer(device.PlayerId, device.Client, name);
    }

    private sealed record Gamer(Guid Id, HttpClient Client, string Pseudo);

    private static SaveSubscription Subscription(string name, bool enable = true, string host = "fcm.googleapis.com") =>
        new($"https://{host}/send/{name}", Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(65)),
            Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(16)), "fr", enable);

    private static Task<HttpResponseMessage> SaveAsync(Gamer gamer, SaveSubscription subscription) =>
        gamer.Client.PutAsJsonAsync("/api/notifications/subscription", subscription, Ct);

    private static async Task<NotificationSettingsResponse> SettingsAsync(Gamer gamer) =>
        (await gamer.Client.GetFromJsonAsync<NotificationSettingsResponse>("/api/notifications", Ct))!;

    private Task<long> CountAsync() => _app.Api.ScalarAsync<long>("SELECT count(*) FROM notifications.subscriptions");

    [Fact]
    public async Task SansIdentite_RienNEstOuvert_UnInvite_SAbonne()
    {
        var client = _app.Browser();
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/notifications", Ct)).StatusCode);

        (await client.PostAsJsonAsync("/api/players/guest", new { }, Ct)).EnsureSuccessStatusCode();
        var guest = new Gamer(Guid.Empty, client, "");

        Assert.False((await SettingsAsync(guest)).Subscribed);
        Assert.Equal(HttpStatusCode.NoContent, (await SaveAsync(guest, Subscription("invite"))).StatusCode);
        Assert.True((await SettingsAsync(guest)).Subscribed);
        Assert.Equal(1, await CountAsync());
    }

    [Fact]
    public async Task UnCompte_SAbonne_EtLaCleNeChangePas()
    {
        var gamer = await NewPlayerAsync();
        var before = await SettingsAsync(gamer);
        Assert.False(before.Subscribed);
        Assert.Equal(65, Base64Url.DecodeFromChars(before.PublicKey).Length);

        Assert.Equal(HttpStatusCode.NoContent, (await SaveAsync(gamer, Subscription("a"))).StatusCode);
        var after = await SettingsAsync(gamer);

        Assert.Equal(before.PublicKey, after.PublicKey);
        Assert.True(after.Subscribed);
        // La clé privée n'est jamais en clair en base.
        Assert.NotEqual(43, await _app.Api.ScalarAsync<int>("SELECT length(protected_private_key) FROM notifications.vapid_keys"));
    }

    [Fact]
    public async Task UnAppareil_NeGardeQuUnAbonnement()
    {
        var gamer = await NewPlayerAsync();
        await SaveAsync(gamer, Subscription("a"));

        // Le navigateur a changé d'adresse.
        await SaveAsync(gamer, Subscription("b"));

        Assert.Equal(1, await CountAsync());
        Assert.Equal("https://fcm.googleapis.com/send/b", await _app.Api.ScalarAsync<string>("SELECT endpoint FROM notifications.subscriptions"));
    }

    [Fact]
    public async Task UneAdresse_NAppartientQuAUnSeulAppareil()
    {
        var first = await NewPlayerAsync();
        var second = await NewPlayerAsync();
        await SaveAsync(first, Subscription("partagee"));
        await SaveAsync(second, Subscription("autre"));

        await SaveAsync(second, Subscription("partagee"));

        Assert.Equal(1, await CountAsync());
        Assert.Equal(second.Id, await _app.Api.ScalarAsync<Guid>("SELECT player_id FROM notifications.subscriptions"));
    }

    [Theory]
    [InlineData("example.com", "fr")]
    [InlineData("localhost", "fr")]
    [InlineData("fcm.googleapis.com", "de")]
    public async Task UnAbonnementInvalide_EstRefuse(string host, string language)
    {
        var gamer = await NewPlayerAsync();

        var response = await SaveAsync(gamer, Subscription("a", host: host) with { Language = language });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(0, await CountAsync());
    }

    [Fact]
    public async Task UnEnvoiAutomatique_NInscritPasUnAutreCompteSurUnNavigateurPartage()
    {
        var first = await NewPlayerAsync();
        var second = await NewPlayerAsync();
        await SaveAsync(first, Subscription("navigateur"));

        Assert.Equal(HttpStatusCode.NoContent, (await SaveAsync(second, Subscription("navigateur", enable: false))).StatusCode);

        Assert.Equal(0, await CountAsync());
    }

    [Fact]
    public async Task UnEnvoiAutomatique_SuitLInviteQuiSeConnecteASonCompte()
    {
        var visitor = _app.Browser();
        (await visitor.PostAsJsonAsync("/api/players/guest", new { }, Ct)).EnsureSuccessStatusCode();
        await SaveAsync(new Gamer(Guid.Empty, visitor, ""), Subscription("navigateur"));
        var account = await NewPlayerAsync();

        Assert.Equal(HttpStatusCode.NoContent, (await SaveAsync(account, Subscription("navigateur", enable: false))).StatusCode);

        Assert.Equal(account.Id, await _app.Api.ScalarAsync<Guid>("SELECT player_id FROM notifications.subscriptions"));
    }

    [Fact]
    public async Task UnEnvoiAutomatique_NeRecreePasCeQueLeJoueurAEteint()
    {
        var gamer = await NewPlayerAsync();
        await SaveAsync(gamer, Subscription("a"));
        (await gamer.Client.DeleteAsync("/api/notifications/subscription", Ct)).EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.NoContent, (await SaveAsync(gamer, Subscription("a", enable: false))).StatusCode);

        Assert.Equal(0, await CountAsync());
    }

    [Fact]
    public async Task Piege48_LaCopieEtLEffacement_PortentLesAbonnements_SansAdresseNiCles()
    {
        var gamer = await NewPlayerAsync();
        var subscription = Subscription("a");
        await SaveAsync(gamer, subscription);

        var export = await gamer.Client.GetStringAsync("/api/players/me/export", Ct);
        var section = JsonDocument.Parse(export).RootElement.GetProperty("modules").GetProperty("notifications");
        Assert.Equal("fr", section.GetProperty("subscriptions")[0].GetProperty("language").GetString());
        Assert.DoesNotContain(subscription.Endpoint, export);
        Assert.DoesNotContain(subscription.Auth, export);

        (await gamer.Client.PostAsJsonAsync("/api/players/me/delete", new DeleteMyAccount(gamer.Pseudo), Ct)).EnsureSuccessStatusCode();

        Assert.Equal(0, await CountAsync());
    }

    [Fact]
    public async Task LAdmin_VoitQuiEstAbonne_SansLesAppareilsDeconnectes()
    {
        var on = await NewPlayerAsync();
        var gone = await NewPlayerAsync();
        await SaveAsync(on, Subscription("on"));
        await SaveAsync(gone, Subscription("gone"));
        (await gone.Client.PostAsync("/api/players/auth/logout", null, Ct)).EnsureSuccessStatusCode();

        var visitor = _app.Browser();
        (await visitor.PostAsJsonAsync("/api/players/guest", new { }, Ct)).EnsureSuccessStatusCode();
        await SaveAsync(new Gamer(Guid.Empty, visitor, ""), Subscription("invite"));

        var response = await _app.Api.CreateClient(TestUser.Admin).GetFromJsonAsync<AdminSubscribersResponse>("/api/admin/notifications", Ct);

        var subscriber = Assert.Single(response!.Subscribers);
        Assert.Equal(on.Id, subscriber.PlayerId);
        Assert.Equal(1, response.GuestCount);
        Assert.Equal(HttpStatusCode.Forbidden, (await on.Client.GetAsync("/api/admin/notifications", Ct)).StatusCode);
    }

    [Theory]
    [InlineData("shown", HttpStatusCode.NoContent)]
    [InlineData("autre", HttpStatusCode.BadRequest)]
    public async Task LePanneau_NeCompteQueSesTroisSuites(string name, HttpStatusCode expected)
    {
        var gamer = await NewPlayerAsync();

        Assert.Equal(expected, (await gamer.Client.PostAsJsonAsync("/api/notifications/prompt", new ReportNotificationPrompt(name), Ct)).StatusCode);
    }

    private static CancellationToken Ct => TestContext.Current.CancellationToken;
}
