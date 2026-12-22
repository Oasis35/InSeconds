using System.Net;
using System.Net.Http.Json;
using System.Text;
using InSeconds.Api.Infrastructure.Settings;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.Infrastructure.Email;
using InSeconds.IntegrationTests.Daily;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>« Signaler un problème » sur une playlist : le mail qui part (destinataire, réponse, corps, diagnostic), qui a le droit, ce qui se passe quand il ne part pas, et ce qui n'est jamais écrit.</summary>
public class ReportPlaylistProblemTests(PostgresFixture postgres) : IAsyncLifetime
{
    private const string Text = "Il manque <b>Daft Punk</b>\nau secours";
    private const string SpotifyLink = "https://open.spotify.com/playlist/37i9dQZF1DX8a1tdzq5tbM";
    private const string IPhone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private readonly ScriptedPlaylistSource _source = new();
    private readonly ScriptedEmailSender _emails = new();
    private readonly CapturingLoggerProvider _logs = new();
    private GameApi _game = null!;

    public async ValueTask InitializeAsync() => _game = await CreateAsync(null);

    public ValueTask DisposeAsync() => _game.DisposeAsync();

    private async Task<GameApi> CreateAsync(IReadOnlyDictionary<string, string>? settings)
    {
        var game = await GameApi.CreateAsync(
            await postgres.CreateDatabaseAsync(), tracks: 0, settings,
            services =>
            {
                services.RemoveAll<IPlaylistSource>();
                services.AddSingleton<IPlaylistSource>(_source);
                services.RemoveAll<IEmailSender>();
                services.AddSingleton<IEmailSender>(_emails);
                services.AddSingleton<ILoggerProvider>(_logs);
            });
        game.Time.SetUtcNow(DateTimeOffset.UtcNow);
        return game;
    }

    private static async Task<Gamer> NewTesterAsync(GameApi game, string pseudo)
    {
        var gamer = await game.NewPlayerAsync(pseudo);
        await game.Api.ExecuteAsync($"INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{gamer.Id}', 'players.tester', now())");
        return gamer;
    }

    private async Task<string> CreateChallengeAsync(Gamer gamer, PlaylistReading? reading = null, string link = "123")
    {
        _source.Reading = reading ?? ScriptedPlaylistSource.Found("Road trip", 12);
        var response = await gamer.Client.PostAsJsonAsync("/api/playlists", new CreatePlaylistChallenge(link), Ct);
        return (await response.Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!.Code;
    }

    private static async Task<HttpResponseMessage> ReportAsync(Gamer gamer, string code, string message = Text, ReportClient? client = null)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, $"/api/playlists/{code}/report")
        {
            Content = JsonContent.Create(new ReportPlaylistProblem(message, client ?? new ReportClient("2026-12-20 08:00 (6545ef50)", "fr", "390x844"))),
        };
        request.Headers.UserAgent.ParseAdd(IPhone);
        return await gamer.Client.SendAsync(request, Ct);
    }

    private static string DiagnosticOf(EmailMessage email)
    {
        var file = Assert.Single(email.Attachments!);
        Assert.Equal("diagnostic.txt", file.Name);
        return Encoding.UTF8.GetString(file.Content.Span);
    }

    private static async Task<string?> CodeOfProblemAsync(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<ProblemDetails>(Ct))!.Extensions["code"]?.ToString();

    [Fact]
    public async Task Signalement_PartAussitotALEditeur_ReponseAuJoueur_CorpsEchappe()
    {
        var alice = await NewTesterAsync(_game, "Alice");
        var code = await CreateChallengeAsync(alice);

        var response = await ReportAsync(alice, code);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var email = Assert.Single(_emails.Sent);
        Assert.Equal(PlaylistsOptions.DefaultReportEmail, email.To);
        Assert.Equal("alice@example.com", email.ReplyTo);
        // Le corps : le message du joueur et rien d'autre ; l'objet, journalisé, ne nomme personne.
        Assert.Equal("<p>Il manque &lt;b&gt;Daft Punk&lt;/b&gt;<br>au secours</p>", email.HtmlBody);
        Assert.Equal($"Signalement playlist n° {await ChallengeIdAsync(code)}", email.Subject);
    }

    [Fact]
    public async Task Diagnostic_DUnePlaylistDeezer_PorteLesIdentifiantsLesCompteursEtLesTitresMuets()
    {
        var alice = await NewTesterAsync(_game, "Alice");
        var found = ((PlaylistReading.Found)ScriptedPlaylistSource.Found("Road trip", 12)).Playlist;
        var code = await CreateChallengeAsync(alice, new PlaylistReading.Found(found with
        {
            AnnouncedTrackCount = 13,
            Silent = [new PlaylistTrack(77, "Daft Punk", "One More Time", "One More Time", null)],
        }));
        var reads = _source.Reads;

        await ReportAsync(alice, code);

        var text = DiagnosticOf(Assert.Single(_emails.Sent));
        var id = await ChallengeIdAsync(code);
        Assert.Contains("Pseudo : Alice\n", text);
        Assert.Contains($"Identifiant du joueur : {alice.Id}\n", text);
        Assert.Contains("Service : Deezer\n", text);
        Assert.Contains("Identifiant Deezer : 9876543210\n", text);
        Assert.Contains("Lien d'origine : https://www.deezer.com/playlist/9876543210\n", text);
        Assert.Contains($"Dernier défi : {id} (code {code})\n", text);
        Assert.Contains($"/admin/playlists?playlist={id}\n", text);
        Assert.Contains("Titres annoncés : 13\n", text);
        Assert.Contains("Titres jouables : 12\n", text);
        Assert.Contains("Titres muets : 1\n", text);
        Assert.Contains("- Daft Punk - One More Time (Deezer 77)\n", text);
        Assert.Contains("Source : accessible\n", text);
        Assert.Contains("Version : 2026-12-20 08:00 (6545ef50)\n", text);
        Assert.Contains("Appareil : Safari · iPhone, 390x844\n", text);
        Assert.Matches("Trace : [0-9a-f]{32}\n", text);
        // Ni Deezer ni Spotify ne sont appelés : seulement ce qui est déjà en base et en cache.
        Assert.Equal(reads, _source.Reads);
    }

    [Fact]
    public async Task Diagnostic_DUnePlaylistSpotify_DonneLesPerdusSansIdentifiantDeezer()
    {
        var alice = await NewTesterAsync(_game, "Alice");
        var code = await CreateChallengeAsync(alice, ScriptedPlaylistSource.FoundFromSpotify("Dance Classics", 40, 42), SpotifyLink);

        await ReportAsync(alice, code);

        var text = DiagnosticOf(Assert.Single(_emails.Sent));
        Assert.Contains("Service : Spotify\n", text);
        Assert.Contains("Identifiant Spotify : 37i9dQZF1DX8a1tdzq5tbM\n", text);
        Assert.Contains($"Lien d'origine : {SpotifyLink}\n", text);
        Assert.Contains("TITRES MUETS (2)\n- Perdu 41 - Chanson 41\n- Perdu 42 - Chanson 42\n", text);
    }

    [Fact]
    public async Task Diagnostic_SansListeEnCache_LeDit_SansLaDemander()
    {
        var alice = await NewTesterAsync(_game, "Alice");
        var code = await CreateChallengeAsync(alice);
        _source.CacheEmpty = true;

        Assert.Equal(HttpStatusCode.NoContent, (await ReportAsync(alice, code)).StatusCode);

        Assert.Contains("Liste pas en mémoire", DiagnosticOf(Assert.Single(_emails.Sent)));
    }

    [Fact]
    public async Task Diagnostic_DUnAncienLien_DonneLeDernierDefi()
    {
        var alice = await NewTesterAsync(_game, "Alice");
        var old = await CreateChallengeAsync(alice);
        _game.Time.Advance(TimeSpan.FromMinutes(5));
        var latest = await CreateChallengeAsync(alice);

        await ReportAsync(alice, old);

        Assert.Contains($"Dernier défi : {await ChallengeIdAsync(latest)} (code {latest})\n", DiagnosticOf(Assert.Single(_emails.Sent)));
    }

    [Fact]
    public async Task Diagnostic_NePorteNiAdresseNiIpNiExtraitNiJeton()
    {
        var alice = await NewTesterAsync(_game, "Alice");
        var code = await CreateChallengeAsync(alice);

        await ReportAsync(alice, code);

        var text = DiagnosticOf(Assert.Single(_emails.Sent));
        // L'adresse du joueur n'est que dans « Répondre à » ; l'en-tête du navigateur est réduit à un libellé.
        foreach (var secret in new[] { "alice@example.com", "Mozilla", "hdnea", "dzcdn", "cdn.example", "preview", "127.0.0.1", "::1", "token", "cookie", "inseconds=" })
            Assert.DoesNotContain(secret, text, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotMatch(@"\b\d{1,3}(\.\d{1,3}){3}\b", text);
    }

    [Fact]
    public async Task Droits_LInviteEstRefuse_LaPlaylistDUnAutreOuInconnueEstIntrouvable()
    {
        var alice = await NewTesterAsync(_game, "Alice");
        var bob = await NewTesterAsync(_game, "Bob");
        var guest = await _game.NewPlayerAsync();
        var code = await CreateChallengeAsync(alice);

        var asGuest = await ReportAsync(guest, code);
        var asOther = await ReportAsync(bob, code);
        var unknown = await ReportAsync(alice, "ZZZZZZZZ");
        var malformed = await ReportAsync(alice, "pas-un-code");

        Assert.Equal(HttpStatusCode.Forbidden, asGuest.StatusCode);
        Assert.Equal(PlaylistsErrorCodes.NotAllowed, await CodeOfProblemAsync(asGuest));
        foreach (var response in new[] { asOther, unknown, malformed })
        {
            Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            Assert.Equal(PlaylistsErrorCodes.ChallengeNotFound, await CodeOfProblemAsync(response));
        }
        Assert.Empty(_emails.Sent);
        Assert.Equal(HttpStatusCode.Unauthorized, (await _game.Api.CreateClient().PostAsJsonAsync($"/api/playlists/{code}/report", new ReportPlaylistProblem(Text, new ReportClient(null, null, null)), Ct)).StatusCode);
    }

    [Fact]
    public async Task Bornes_UnMessageVideOuTropLong_OuUnChampDuNavigateurTropLong_EstRefuse()
    {
        var alice = await NewTesterAsync(_game, "Alice");
        var code = await CreateChallengeAsync(alice);

        Assert.Equal(HttpStatusCode.BadRequest, (await ReportAsync(alice, code, "  \n ")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await ReportAsync(alice, code, new string('a', 2001))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await ReportAsync(alice, code, client: new ReportClient(new string('1', 81), "fr", null))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await ReportAsync(alice, code, client: new ReportClient(null, new string('f', 11), null))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await ReportAsync(alice, code, client: new ReportClient(null, "fr", new string('x', 101)))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await alice.Client.PostAsJsonAsync($"/api/playlists/{code}/report", new { message = Text }, Ct)).StatusCode);
        Assert.Empty(_emails.Sent);

        Assert.Equal(HttpStatusCode.NoContent, (await ReportAsync(alice, code, new string('a', 2000), new ReportClient(null, null, null))).StatusCode);
    }

    [Fact]
    public async Task EnvoiRate_RendUn503AuCodeStable_EtNeGardeRien()
    {
        var alice = await NewTesterAsync(_game, "Alice");
        var code = await CreateChallengeAsync(alice);
        _emails.Failure = new HttpRequestException("Brevo a répondu 500 pour alice@example.com");

        var response = await ReportAsync(alice, code);

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        Assert.Equal("playlists.report_failed", await CodeOfProblemAsync(response));
        // Rien en file : ni message en attente, ni message en erreur (le texte du joueur y resterait).
        Assert.Equal(0L, await _game.Api.ScalarAsync<long>("SELECT (SELECT count(*) FROM messaging.wolverine_outgoing_envelopes) + (SELECT count(*) FROM messaging.wolverine_dead_letters)"));

        _emails.Failure = null;
        Assert.Equal(HttpStatusCode.NoContent, (await ReportAsync(alice, code)).StatusCode);
    }

    [Fact]
    public async Task EnvoiTropLent_EstUnEchec_PasUneAttenteSansFin()
    {
        var alice = await NewTesterAsync(_game, "Alice");
        var code = await CreateChallengeAsync(alice);
        _emails.Hang = true;

        var pending = ReportAsync(alice, code);
        await _emails.Started.Task.WaitAsync(TimeSpan.FromSeconds(30), Ct);
        _game.Time.Advance(ReportPlaylistProblemEndpoint.SendTimeout);

        Assert.Equal(HttpStatusCode.ServiceUnavailable, (await pending.WaitAsync(TimeSpan.FromSeconds(30), Ct)).StatusCode);
    }

    [Fact]
    public async Task Journaux_NiPseudoNiAdresseNiTexteNiCode_MemeQuandLEnvoiRate()
    {
        var alice = await NewTesterAsync(_game, "AliceSecrete");
        var code = await CreateChallengeAsync(alice, ScriptedPlaylistSource.Found("Titre Confidentiel", 12));

        await ReportAsync(alice, code, "Message Confidentiel");
        _emails.Failure = new HttpRequestException("Brevo a répondu 500 pour alicesecrete@example.com");
        await ReportAsync(alice, code, "Message Confidentiel");

        Assert.Contains(_logs.Messages, m => m.StartsWith("Signalement envoyé par mail", StringComparison.Ordinal));
        Assert.Contains(_logs.Messages, m => m.StartsWith("Signalement non envoyé", StringComparison.Ordinal) && m.EndsWith("(HttpRequestException)", StringComparison.Ordinal));
        foreach (var secret in new[] { "AliceSecrete", "@example.com", "Confidentiel" })
            Assert.DoesNotContain(_logs.Messages, m => m.Contains(secret, StringComparison.OrdinalIgnoreCase));
        Assert.DoesNotContain(_logs.Messages, m => m.StartsWith("Signalement", StringComparison.Ordinal) && m.Contains(code, StringComparison.Ordinal));
    }

    [Fact]
    public async Task Destinataire_SeRegleAChaud()
    {
        var alice = await NewTesterAsync(_game, "Alice");
        var code = await CreateChallengeAsync(alice);
        await using (var scope = _game.Api.Services.CreateAsyncScope())
            await scope.ServiceProvider.GetRequiredService<SettingsStore>().SetAsync("Playlists:ReportEmail", "autre@example.com", Ct);

        await ReportAsync(alice, code);

        Assert.Equal("autre@example.com", Assert.Single(_emails.Sent).To);
    }

    [Fact]
    public async Task Debit_CinqParHeureEtParJoueur()
    {
        await using var limited = await CreateAsync(new Dictionary<string, string> { ["RateLimiting:Enabled"] = "true" });
        var alice = await NewTesterAsync(limited, "Alice");
        var bob = await NewTesterAsync(limited, "Bob");
        var code = await CreateChallengeAsync(alice);
        var other = await CreateChallengeAsync(bob);

        for (var i = 0; i < 5; i++)
            Assert.Equal(HttpStatusCode.NoContent, (await ReportAsync(alice, code)).StatusCode);

        Assert.Equal(HttpStatusCode.TooManyRequests, (await ReportAsync(alice, code)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await ReportAsync(bob, other)).StatusCode);
        Assert.Equal(6, _emails.Sent.Count);
    }

    private Task<int> ChallengeIdAsync(string code) => _game.Api.ScalarAsync<int>($"SELECT id FROM playlists.playlist_challenges WHERE code = '{code}'");

    /// <summary>Garde les emails, ou échoue, ou ne répond jamais.</summary>
    private sealed class ScriptedEmailSender : IEmailSender
    {
        private readonly System.Collections.Concurrent.ConcurrentQueue<EmailMessage> _sent = new();

        public IReadOnlyCollection<EmailMessage> Sent => _sent;

        public Exception? Failure { get; set; }

        public bool Hang { get; set; }

        public TaskCompletionSource Started { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);

        public async Task SendAsync(EmailMessage message, CancellationToken ct = default)
        {
            Started.TrySetResult();
            if (Hang)
                await Task.Delay(Timeout.Infinite, ct);
            if (Failure is not null)
                throw Failure;
            _sent.Enqueue(message);
        }
    }
}
