using System.Buffers.Text;
using System.Net;
using System.Security.Cryptography;
using System.Text.Json;
using InSeconds.Api.Modules.Notifications.Application;
using InSeconds.Api.Modules.Players.Application;
using InSeconds.Api.Modules.Players.Auth;
using InSeconds.IntegrationTests.Players;
using Microsoft.Extensions.DependencyInjection;

namespace InSeconds.IntegrationTests.Notifications;

/// <summary>Les abonnements par HTTP, avec de vrais cookies : réservés aux testeurs, un par appareil, effacés avec le joueur.</summary>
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
    private async Task<Gamer> NewPlayerAsync(bool tester = true)
    {
        var name = $"Joueur{++_players}";
        var device = await _app.SignInDeviceAsync($"{name.ToLowerInvariant()}@example.com", name);
        if (tester)
            await _app.Api.ExecuteAsync($"INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{device.PlayerId}', 'players.tester', now())");
        Forget(device.PlayerId);
        return new Gamer(device.PlayerId, device.Client, name);
    }

    private void Forget(Guid playerId) => _app.Api.Services.GetRequiredService<IDeviceSessionValidationCache>().ForgetPlayer(playerId);

    private sealed record Gamer(Guid Id, HttpClient Client, string Pseudo);

    private static SaveSubscription Subscription(string name, IReadOnlyList<string>? disabled = null, string host = "fcm.googleapis.com") =>
        new($"https://{host}/send/{name}", Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(65)),
            Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(16)), "fr", disabled);

    private static Task<HttpResponseMessage> SaveAsync(Gamer gamer, SaveSubscription subscription) =>
        gamer.Client.PutAsJsonAsync("/api/notifications/subscription", subscription, Ct);

    private static async Task<NotificationSettingsResponse> SettingsAsync(Gamer gamer) =>
        (await gamer.Client.GetFromJsonAsync<NotificationSettingsResponse>("/api/notifications", Ct))!;

    private Task<long> CountAsync() => _app.Api.ScalarAsync<long>("SELECT count(*) FROM notifications.subscriptions");

    [Fact]
    public async Task SansLeDroitTesteur_RienNEstOuvert()
    {
        var player = await NewPlayerAsync(tester: false);

        Assert.Equal(HttpStatusCode.Forbidden, (await player.Client.GetAsync("/api/notifications", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await SaveAsync(player, Subscription("a"))).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await _app.Api.CreateClient().GetAsync("/api/notifications", Ct)).StatusCode);
        Assert.Equal(0, await CountAsync());
    }

    [Fact]
    public async Task UnTesteur_SAbonne_PuisRetrouveSesChoix_EtLaCleNeChangePas()
    {
        var gamer = await NewPlayerAsync();
        var before = await SettingsAsync(gamer);
        Assert.Null(before.Subscription);
        Assert.Contains(before.Types, type => type.Key == "daily.reminder");
        Assert.Equal(65, Base64Url.DecodeFromChars(before.PublicKey).Length);

        Assert.Equal(HttpStatusCode.NoContent, (await SaveAsync(gamer, Subscription("a", ["daily.reminder"]))).StatusCode);
        var after = await SettingsAsync(gamer);

        Assert.Equal(before.PublicKey, after.PublicKey);
        Assert.Equal(["daily.reminder"], after.Subscription!.DisabledTypes);
        // La clé privée n'est jamais en clair en base.
        Assert.NotEqual(43, await _app.Api.ScalarAsync<int>("SELECT length(protected_private_key) FROM notifications.vapid_keys"));
    }

    [Fact]
    public async Task UnAppareil_NeGardeQuUnAbonnement_EtSesChoixSansLesRenvoyer()
    {
        var gamer = await NewPlayerAsync();
        await SaveAsync(gamer, Subscription("a", ["daily.reminder"]));

        // Le navigateur a changé d'adresse.
        await SaveAsync(gamer, Subscription("b"));

        Assert.Equal(1, await CountAsync());
        Assert.Equal("https://fcm.googleapis.com/send/b", await _app.Api.ScalarAsync<string>("SELECT endpoint FROM notifications.subscriptions"));
        Assert.Equal(["daily.reminder"], (await SettingsAsync(gamer)).Subscription!.DisabledTypes);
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
    [InlineData("example.com", "fr", null)]
    [InlineData("localhost", "fr", null)]
    [InlineData("fcm.googleapis.com", "de", null)]
    [InlineData("fcm.googleapis.com", "fr", "daily.inconnu")]
    public async Task UnAbonnementInvalide_EstRefuse(string host, string language, string? disabled)
    {
        var gamer = await NewPlayerAsync();

        var response = await SaveAsync(gamer, Subscription("a", disabled is null ? null : [disabled], host) with { Language = language });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(0, await CountAsync());
    }

    [Fact]
    public async Task UnEnvoiSansChoix_NInscritPasUnAutreCompteSurUnNavigateurPartage()
    {
        var first = await NewPlayerAsync();
        var second = await NewPlayerAsync();
        await SaveAsync(first, Subscription("navigateur", []));

        Assert.Equal(HttpStatusCode.NoContent, (await SaveAsync(second, Subscription("navigateur"))).StatusCode);

        Assert.Equal(0, await CountAsync());
    }

    [Fact]
    public async Task SeDesabonner_ResteOuvertSansLeDroit()
    {
        var gamer = await NewPlayerAsync();
        await SaveAsync(gamer, Subscription("a"));
        await _app.Api.ExecuteAsync($"DELETE FROM players.account_permissions WHERE player_id = '{gamer.Id}'");
        Forget(gamer.Id);

        var response = await gamer.Client.DeleteAsync("/api/notifications/subscription", Ct);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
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
    public async Task LAdmin_VoitQuiEstAbonne_SansLesAppareilsDeconnectesNiCeuxQuiOntToutCoupe()
    {
        var on = await NewPlayerAsync();
        var muted = await NewPlayerAsync();
        var gone = await NewPlayerAsync();
        await SaveAsync(on, Subscription("on"));
        await SaveAsync(muted, Subscription("muted", ["daily.reminder", "daily.streak"]));
        await SaveAsync(gone, Subscription("gone"));
        (await gone.Client.PostAsync("/api/players/auth/logout", null, Ct)).EnsureSuccessStatusCode();

        var response = await _app.Api.CreateClient(TestUser.Admin).GetFromJsonAsync<AdminSubscribersResponse>("/api/admin/notifications", Ct);

        var subscriber = Assert.Single(response!.Subscribers);
        Assert.Equal(on.Id, subscriber.PlayerId);
        Assert.Equal(["daily.reminder", "daily.streak"], subscriber.Types);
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
