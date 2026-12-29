using System.Net;
using System.Net.Sockets;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace InSeconds.Infrastructure.RateLimiting;

public sealed class RateLimitingOptions
{
    public const string Section = "RateLimiting";

    /// <summary>
    /// <c>false</c> en test (configuration de l'environnement <c>Testing</c>) : les politiques restent
    /// déclarées sur les routes, mais ne limitent plus rien. Jamais de condition dans le code.
    /// </summary>
    public bool Enabled { get; set; } = true;
}

public static class RateLimitingServiceCollectionExtensions
{
    /// <summary>
    /// Limites par IP réelle (voir <c>TrustedProxyNetworks</c>), ou par joueur pour les
    /// routes d'un joueur identifié (S11 : changement d'email, révocation d'appareils).
    /// </summary>
    internal static readonly IReadOnlyDictionary<string, (int PermitLimit, TimeSpan Window, PartitionBy By)> Limits =
        new Dictionary<string, (int, TimeSpan, PartitionBy)>
        {
            // Le délai de 60 s par adresse n'empêche pas d'écrire à une victime chaque minute,
            // ni de solliciter Brevo en masse sur des adresses différentes.
            [RateLimitPolicies.MagicLinkRequest] = (5, TimeSpan.FromMinutes(10), PartitionBy.Ip),
            [RateLimitPolicies.EmailChangeRequest] = (5, TimeSpan.FromMinutes(10), PartitionBy.Player),
            // Large : un joueur qui fait le ménage dans ses appareils n'est jamais gêné.
            [RateLimitPolicies.DeviceRevocation] = (20, TimeSpan.FromMinutes(10), PartitionBy.Player),
            // Généreux : un vrai joueur qui recharge ou relance plusieurs fois n'est jamais gêné.
            [RateLimitPolicies.PlayerCreation] = (30, TimeSpan.FromMinutes(10), PartitionBy.Ip),
            // Le front plafonne déjà ses envois par page.
            [RateLimitPolicies.ClientErrorReport] = (20, TimeSpan.FromMinutes(5), PartitionBy.Ip),
            // Le navigateur envoie un rapport par violation (report-uri) ou par lot (report-to) : une page qui viole la CSP
            // à chaque visite en envoie quelques-uns, rien de plus.
            [RateLimitPolicies.CspReport] = (30, TimeSpan.FromMinutes(5), PartitionBy.Ip),
            // L'autocomplétion envoie une requête par frappe (après 300 ms de pause), plusieurs fois par morceau, parfois derrière un NAT
            // partagé : 60 / 5 min coupait les suggestions d'un joueur (journal RateLimited du 12/12/2026). 600 / 5 min, c'est 2 requêtes par
            // seconde au plus pour une IP, soit un cinquième du quota Deezer (~50 requêtes / 5 s) si aucune n'est servie par le cache ; plusieurs IP
            // à ce maximum partageraient ce quota (et `catalogue-refresh`) : à resserrer si des 429 Deezer apparaissent.
            [RateLimitPolicies.CatalogueSearch] = (600, TimeSpan.FromMinutes(5), PartitionBy.Ip),
            // Large : chaque jour feuilleté fait deux requêtes (les réponses de tous, la partie du joueur), parfois derrière un NAT partagé.
            [RateLimitPolicies.DailyArchive] = (300, TimeSpan.FromMinutes(5), PartitionBy.Ip),
            // Un jour feuilleté a cinq morceaux, qu'on réécoute parfois : jamais gêné, mais pas de quoi vider le quota Deezer.
            [RateLimitPolicies.DailyArchivePreview] = (40, TimeSpan.FromMinutes(5), PartitionBy.Ip),
            // Un joueur crée ou rejoint quelques groupes : 20 écritures en 10 minutes ne gênent personne et bornent les lignes créées.
            [RateLimitPolicies.SocialWrite] = (20, TimeSpan.FromMinutes(10), PartitionBy.Player),
            // Valeurs très larges, à resserrer seulement après avoir regardé les 429 : une partie du jour, c'est un démarrage, cinq réponses. Par joueur, donc un réseau partagé (école, bureau) n'est jamais gêné ; sans identité, par IP.
            [RateLimitPolicies.DailyStart] = (30, TimeSpan.FromMinutes(10), PartitionBy.Player),
            [RateLimitPolicies.DailyAnswer] = (60, TimeSpan.FromMinutes(5), PartitionBy.Player),
            // Un lien s'ouvre une fois par ami : large pour un NAT partagé, trop étroit pour deviner des codes (31⁸ possibles).
            [RateLimitPolicies.SocialInvitation] = (60, TimeSpan.FromMinutes(5), PartitionBy.Ip),
            // Un aperçu de playlist demande un titre puis une image, un joueur qui ouvre le lien un titre : large pour un NAT, toujours trop étroit pour
            // deviner un code. Au-delà, l'aperçu montre ses textes et images fixes, la page s'ouvre quand même.
            [RateLimitPolicies.SharePreview] = (120, TimeSpan.FromMinutes(5), PartitionBy.Ip),
            // Un contributeur tape quelques recherches par morceau cherché : large pour lui, mais le quota Deezer est partagé. Cette limite borne
            // les lectures chez Deezer qu'une proposition déclenche, même quand elle est ignorée.
            [RateLimitPolicies.ContributionSearch] = (60, TimeSpan.FromMinutes(5), PartitionBy.Player),
            // Chaque création lit une playlist chez Deezer (jusqu'à plusieurs pages) : par joueur, 10 en 10 minutes suffisent à enchaîner des essais.
            [RateLimitPolicies.PlaylistsWrite] = (10, TimeSpan.FromMinutes(10), PartitionBy.Player),
            // La liste « Tes playlists » se relit toutes les 60 s tant que l'écran est ouvert (10 en 10 minutes), plus l'ouverture, la relecture après vérification et les reprises
            // après une pause : 40 en 10 minutes ne gênent personne, et un onglet qui s'emballerait reste borné. Chaque relecture ne coûte qu'une requête de base et au plus
            // RefreshOnOpenMax appels légers chez Deezer, en file séquentielle.
            [RateLimitPolicies.PlaylistsRead] = (40, TimeSpan.FromMinutes(10), PartitionBy.Player),
            // L'avancement d'une préparation se relit toutes les 3 s tant qu'elle avance, soit 200 en 10 minutes par écran ouvert ; une requête de base, rien chez Deezer.
            [RateLimitPolicies.PlaylistsImports] = (450, TimeSpan.FromMinutes(10), PartitionBy.Player),
            // Chaque signalement part tout de suite par mail chez Brevo (quota d'envoi partagé avec les liens de connexion) : cinq par heure laissent réessayer après une panne.
            [RateLimitPolicies.PlaylistsReport] = (5, TimeSpan.FromHours(1), PartitionBy.Player),
            // Une partie, c'est un démarrage, l'écoute de chaque morceau, des indices et cinq réponses : par joueur, pour qu'un réseau partagé ne soit pas gêné.
            [RateLimitPolicies.PlaylistsPlay] = (150, TimeSpan.FromMinutes(5), PartitionBy.Player),
            [RateLimitPolicies.PlaylistsPreview] = (40, TimeSpan.FromMinutes(5), PartitionBy.Ip),
            [RateLimitPolicies.ContributionPropose] = (30, TimeSpan.FromMinutes(10), PartitionBy.Player),
            // L'appli renvoie l'abonnement à chaque ouverture et changement de langue : large pour cet usage, borne les écritures en rafale.
            [RateLimitPolicies.NotificationsWrite] = (60, TimeSpan.FromMinutes(10), PartitionBy.Player),
            // Une lecture toutes les 2 s, c'est 150 en 5 minutes par écran ouvert ; le reste laisse un second onglet, l'écoute et les réponses.
            [RateLimitPolicies.LivePlay] = (400, TimeSpan.FromMinutes(5), PartitionBy.Player),
        };

    /// <summary>Les plafonds par IP (<see cref="IpCapAttribute"/>) : nombre d'appels et fenêtre.</summary>
    internal static readonly IReadOnlyDictionary<string, (int PermitLimit, TimeSpan Window)> IpCapLimits =
        new Dictionary<string, (int, TimeSpan)>
        {
            [IpCaps.Start] = (300, TimeSpan.FromMinutes(10)),
            [IpCaps.Report] = (10, TimeSpan.FromDays(1)),
        };

    /// <param name="playerKey">
    /// Identifiant du joueur de la requête, pour les limites par joueur (l'API seule connaît ses claims).
    /// Sans joueur identifié, ces limites retombent sur l'IP.
    /// </param>
    public static IServiceCollection AddInSecondsRateLimiting(
        this IServiceCollection services, IConfiguration configuration, Func<HttpContext, string?>? playerKey = null)
    {
        var options = configuration.GetSection(RateLimitingOptions.Section).Get<RateLimitingOptions>() ?? new();

        services.AddRateLimiter(limiter =>
        {
            limiter.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            limiter.OnRejected = WriteProblemAsync;
            limiter.GlobalLimiter = IpCapLimiter(options.Enabled);

            foreach (var (policy, limit) in Limits)
                limiter.AddPolicy(policy, httpContext => options.Enabled
                    ? RateLimitPartition.GetSlidingWindowLimiter(PartitionKey(httpContext, limit.By, playerKey), _ => new SlidingWindowRateLimiterOptions
                    {
                        PermitLimit = limit.PermitLimit,
                        Window = limit.Window,
                        SegmentsPerWindow = 5,
                        QueueLimit = 0,
                    })
                    : RateLimitPartition.GetNoLimiter(string.Empty));
        });
        return services;
    }

    /// <summary>Le limiteur des routes qui portent un <see cref="IpCapAttribute"/> : une fenêtre par IP et par plafond ; aucune limite pour les autres routes.</summary>
    internal static PartitionedRateLimiter<HttpContext> IpCapLimiter(bool enabled) =>
        PartitionedRateLimiter.Create<HttpContext, string>(httpContext =>
        {
            var cap = httpContext.GetEndpoint()?.Metadata.GetMetadata<IpCapAttribute>();
            if (!enabled || cap is null || !IpCapLimits.TryGetValue(cap.Name, out var limit))
                return RateLimitPartition.GetNoLimiter(string.Empty);
            return RateLimitPartition.GetSlidingWindowLimiter(cap.Name + ":" + ClientIp(httpContext), _ => new SlidingWindowRateLimiterOptions
            {
                PermitLimit = limit.PermitLimit,
                Window = limit.Window,
                SegmentsPerWindow = 5,
                QueueLimit = 0,
            });
        });

    internal static string PartitionKey(HttpContext httpContext, PartitionBy by, Func<HttpContext, string?>? playerKey) =>
        by == PartitionBy.Player && playerKey?.Invoke(httpContext) is { } player
            ? "player:" + player
            : "ip:" + ClientIp(httpContext);

    /// <summary>
    /// IP du joueur, une fois <c>X-Forwarded-For</c> déroulé par <c>UseForwardedHeaders</c>. En IPv6, son bloc /64 : un abonné en a des
    /// milliards d'adresses, qui auraient sinon chacune leur compteur.
    /// </summary>
    internal static string ClientIp(HttpContext httpContext)
    {
        var address = httpContext.Connection.RemoteIpAddress;
        if (address is null)
            return "unknown";
        if (address.IsIPv4MappedToIPv6)
            return address.MapToIPv4().ToString();
        if (address.AddressFamily != AddressFamily.InterNetworkV6)
            return address.ToString();

        var bytes = address.GetAddressBytes();
        Array.Clear(bytes, 8, 8);
        return new IPAddress(bytes) + "/64";
    }

    /// <summary>Un 429 au même format que les autres erreurs (ProblemDetails, code et traceId).</summary>
    private static async ValueTask WriteProblemAsync(OnRejectedContext context, CancellationToken ct)
    {
        var httpContext = context.HttpContext;
        if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter))
            httpContext.Response.Headers.RetryAfter = ((int)Math.Ceiling(retryAfter.TotalSeconds)).ToString(System.Globalization.CultureInfo.InvariantCulture);

        // Pour voir qui se heurte à une limite avant de la resserrer : la route seulement, jamais l'IP ni le joueur.
        RateLimitLog.Rejected(httpContext.RequestServices.GetRequiredService<ILoggerFactory>().CreateLogger("InSeconds.RateLimiting"),
            httpContext.GetEndpoint()?.DisplayName ?? "unknown");

        var problems = httpContext.RequestServices.GetRequiredService<IProblemDetailsService>();
        await problems.WriteAsync(new ProblemDetailsContext
        {
            HttpContext = httpContext,
            ProblemDetails = { Status = StatusCodes.Status429TooManyRequests },
        });
    }
}

internal static partial class RateLimitLog
{
    [LoggerMessage(EventId = 1110, Level = LogLevel.Warning, Message = "RateLimited: {Route}")]
    internal static partial void Rejected(ILogger logger, string route);
}

/// <summary>Ce que compte une limite : les requêtes d'une IP, ou celles d'un joueur.</summary>
internal enum PartitionBy
{
    Ip,
    Player,
}
