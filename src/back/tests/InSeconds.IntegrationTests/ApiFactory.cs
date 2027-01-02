using InSeconds.Api.Testing.Deezer;
using InSeconds.Api.Testing.MusicBrainz;
using InSeconds.Api.Testing.YouTube;
using JasperFx.CommandLine;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.Mvc.Testing.Handlers;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;

namespace InSeconds.IntegrationTests;

/// <summary>L'API complète, en mémoire, sur une base de test.</summary>
public sealed class ApiFactory(
    string connectionString,
    Action<IServiceCollection>? configureServices = null,
    IReadOnlyDictionary<string, string>? settings = null,
    string environment = "Testing")
    : WebApplicationFactory<Program>
{
    static ApiFactory()
    {
        // Program.cs se termine par RunJasperFxCommands : sous WebApplicationFactory, l'hôte doit
        // être démarré par la commande, sinon le serveur de test ne reçoit jamais l'application.
        JasperFxEnvironment.AutoStartHost = true;
    }

    /// <summary>Le front local, origine de confiance de la vérification du lien magique (piège 22).</summary>
    public const string FrontOrigin = "http://localhost:5176";

    public string ConnectionString => connectionString;

    /// <summary>Ce que le faux Deezer a reçu, et le comportement que le test lui impose.</summary>
    public FakeDeezerState FakeDeezer => Services.GetRequiredService<FakeDeezerState>();

    /// <summary>Ce que le faux YouTube a reçu, et le comportement que le test lui impose.</summary>
    public FakeYouTubeState FakeYouTube => Services.GetRequiredService<FakeYouTubeState>();

    /// <summary>Les codes ISRC que le faux MusicBrainz connaît.</summary>
    public FakeMusicBrainzState FakeMusicBrainz => Services.GetRequiredService<FakeMusicBrainzState>();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment(environment);
        builder.UseSetting("ConnectionStrings:DefaultConnection", connectionString);
        // Les tests d'intégration appellent les tâches directement : pas de serveur Hangfire.
        builder.UseSetting("Jobs:Server:Enabled", "false");
        // Les politiques restent sur les routes, mais ne limitent rien (RateLimitingTests les active).
        builder.UseSetting("RateLimiting:Enabled", "false");
        builder.UseSetting("Auth:TrustedOrigins:0", FrontOrigin);
        // Jamais le vrai Deezer : le faux, sans la résilience HTTP (ses nouvelles tentatives ralentiraient les tests d'erreur).
        builder.UseSetting("Deezer:ResilienceEnabled", "false");
        // Le budget d'appels et la mémoire des adresses ont leurs tests : les autres tests ne doivent ni attendre ni garder une adresse.
        builder.UseSetting("Deezer:RequestBudgetEnabled", "false");
        builder.UseSetting("Deezer:PreviewCacheEnabled", "false");
        // Le faux Deezer sert l'extrait synthétique depuis localhost : seul hôte joint par le téléchargement des extraits.
        builder.UseSetting("Deezer:PreviewHostSuffix", "localhost");
        // Jamais le vrai YouTube : le faux, sans la résilience HTTP, avec une clé factice (sans clé, le client ne fait aucun appel).
        builder.UseSetting("YouTube:ResilienceEnabled", "false");
        builder.UseSetting("YouTube:ApiKey", "test-key");
        foreach (var (key, value) in settings ?? new Dictionary<string, string>())
            builder.UseSetting(key, value);

        builder.ConfigureTestServices(services =>
        {
            services.AddTestAuthentication();
            services.AddFakeDeezer();
            services.AddFakeYouTube();
            services.AddFakeMusicBrainz();
            configureServices?.Invoke(services);
        });
    }

    /// <summary>
    /// Libère les connexions que les pools Npgsql (EF, Wolverine, Hangfire) de cette API gardent ouvertes : sans cela,
    /// chaque API de test laisse ses connexions inactives jusqu'à leur expiration, et la suite atteint la limite du serveur.
    /// </summary>
    public override async ValueTask DisposeAsync()
    {
        await base.DisposeAsync();
        NpgsqlConnection.ClearAllPools();
        GC.SuppressFinalize(this);
    }

    /// <summary>Client HTTP qui suit les redirections et garde ses cookies, quelle que soit l'horloge du test.</summary>
    public new HttpClient CreateClient() => CreateDefaultClient(
        ClientOptions.BaseAddress,
        new RedirectHandler(ClientOptions.MaxAutomaticRedirections),
        new FixedClockCookieHandler());

    /// <summary>Client HTTP authentifié comme un joueur (voir <see cref="TestAuthHandler"/>).</summary>
    public HttpClient CreateClient(TestUser user)
    {
        var client = CreateClient();
        user.Apply(client);
        return client;
    }

    public async Task ExecuteAsync(string sql)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand(sql, connection);
        await command.ExecuteNonQueryAsync();
    }

    public async Task<T?> ScalarAsync<T>(string sql)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand(sql, connection);
        var value = await command.ExecuteScalarAsync();
        return value is null or DBNull ? default : (T)value;
    }
}
