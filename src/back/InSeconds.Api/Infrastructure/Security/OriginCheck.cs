using InSeconds.Api.Infrastructure.Errors;
using InSeconds.Api.Infrastructure.Hosting;
using InSeconds.Infrastructure.Http;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.Extensions.Options;
using InSeconds.Api.Infrastructure.Settings;

namespace InSeconds.Api.Infrastructure.Security;

/// <summary>Ce que le contrôle d'origine fait d'une requête qui écrit depuis une origine inconnue.</summary>
public enum OriginCheckMode
{
    /// <summary>Rien n'est contrôlé.</summary>
    Off,

    /// <summary>La requête passe, un journal la signale (1120) : pour vérifier qu'aucun front légitime n'est inconnu avant de bloquer.</summary>
    Observe,

    /// <summary>La requête est refusée (403 <c>common.forbidden</c>).</summary>
    Enforce,
}

/// <summary>Réglage <c>Security:OriginCheck:Mode</c>, relu à chaud : <c>Off</c>, <c>Observe</c> (défaut) ou <c>Enforce</c>. Une valeur inconnue : le défaut.</summary>
public sealed class OriginCheckOptions
{
    public const string Section = "Security:OriginCheck";

    [NotHotSetting("contrôle de sécurité (observer ou refuser) : réglé en SQL, jamais à l'écran")]
    public string Mode { get; set; } = nameof(OriginCheckMode.Observe);

    public OriginCheckMode EffectiveMode =>
        Enum.TryParse<OriginCheckMode>(Mode, ignoreCase: true, out var mode) && Enum.IsDefined(mode) ? mode : OriginCheckMode.Observe;
}

/// <summary>
/// Anti-CSRF des routes qui écrivent (piège 22, étendu) : un navigateur envoie toujours <c>Origin</c> sur un POST, PUT, PATCH ou DELETE ; si elle est
/// présente et n'est pas une origine de confiance (<see cref="AllowedOrigins"/>), la requête vient d'un autre site. Le cookie est <c>SameSite=Lax</c> et le
/// CORS ne laisse pas lire la réponse, mais <c>dev.inseconds.cc</c> est same-site avec la prod : un contenu hostile sur ce sous-domaine enverrait un POST
/// sans corps avec le cookie. Sans <c>Origin</c> (curl, tests, tâches), la requête passe : ce n'est pas un navigateur. Seule l'origine exacte compte,
/// jamais <c>Sec-Fetch-Site: same-site</c> : le front (<c>inseconds.cc</c>) et l'API (<c>api.inseconds.cc</c>) sont same-site.
/// </summary>
public sealed class OriginCheckMiddleware(
    RequestDelegate next, IOptionsMonitor<OriginCheckOptions> options, IConfiguration configuration, ILogger<OriginCheckMiddleware> logger)
{
    private const int LoggedOriginLength = 100;

    public async Task InvokeAsync(HttpContext context)
    {
        ArgumentNullException.ThrowIfNull(context);
        var mode = options.CurrentValue.EffectiveMode;
        if (mode != OriginCheckMode.Off && IsChecked(context.Request) && ForeignOrigin(context.Request) is { } origin)
        {
            OriginLog.Foreign(logger, context.Request.Method, Clean(LinkSecrets.Paths.Mask(context.Request.Path.Value) ?? ""), Clean(origin), mode.ToString());
            if (mode == OriginCheckMode.Enforce)
            {
                await Reject(context);
                return;
            }
        }

        await next(context);
    }

    /// <summary>Une requête qui écrit sous <c>/api</c>, ou l'ouverture d'un WebSocket (un GET que CORS ne filtre pas). Les rapports de violation de la CSP sont envoyés par le navigateur lui-même, hors du contrôle.</summary>
    internal static bool IsChecked(HttpRequest request) =>
        (request.Method is "POST" or "PUT" or "PATCH" or "DELETE"
            || string.Equals(request.Headers.Upgrade, "websocket", StringComparison.OrdinalIgnoreCase))
        && request.Path.StartsWithSegments("/api", StringComparison.OrdinalIgnoreCase)
        && !request.Path.StartsWithSegments("/api/csp-reports", StringComparison.OrdinalIgnoreCase);

    /// <summary>L'origine de la requête quand elle est présente et inconnue, sinon <c>null</c>.</summary>
    private string? ForeignOrigin(HttpRequest request)
    {
        var origin = request.Headers.Origin.ToString();
        return string.IsNullOrEmpty(origin) || AllowedOrigins.Contains(configuration, origin) ? null : origin;
    }

    private static async Task Reject(HttpContext context)
    {
        context.Response.StatusCode = StatusCodes.Status403Forbidden;
        var problems = context.RequestServices.GetRequiredService<IProblemDetailsService>();
        await problems.WriteAsync(new ProblemDetailsContext
        {
            HttpContext = context,
            ProblemDetails = ApiProblem.Of(StatusCodes.Status403Forbidden, ErrorCodes.Forbidden, "Origine non autorisée."),
        });
    }

    /// <summary>Une origine est écrite par le client : une ligne, sans caractère de contrôle, bornée.</summary>
    private static string Clean(string origin)
    {
        var line = ReportClientErrorEndpoint.ToSingleLine(origin, ' ') ?? "";
        return line.Length <= LoggedOriginLength ? line : line[..LoggedOriginLength];
    }
}

internal static partial class OriginLog
{
    [LoggerMessage(EventId = 1120, Level = LogLevel.Warning,
        Message = "Origine non autorisée sur {Method} {Route} : {Origin} (mode {Mode}).")]
    internal static partial void Foreign(ILogger logger, string method, string route, string origin, string mode);
}

/// <summary>
/// Les routes publiques qui reçoivent un corps d'un navigateur sans identité (<c>/api/client-errors</c>, <c>/api/csp-reports</c>) lisent au plus
/// <see cref="MaxBytes"/> : sans cela, la limite est celle de Kestrel (30 Mo) et un client envoie des corps géants avant toute validation.
/// </summary>
public sealed class PublicBodyLimitMiddleware(RequestDelegate next)
{
    /// <summary>Un message (1 000 caractères) et une pile (8 000) échappés en JSON tiennent largement.</summary>
    public const long MaxBytes = 64 * 1024;

    public async Task InvokeAsync(HttpContext context)
    {
        ArgumentNullException.ThrowIfNull(context);
        if (!IsLimited(context.Request.Path) || context.Features.Get<IHttpMaxRequestBodySizeFeature>() is not { IsReadOnly: false } feature)
        {
            await next(context);
            return;
        }

        feature.MaxRequestBodySize = MaxBytes;
        try
        {
            await next(context);
        }
        catch (BadHttpRequestException ex) when (ex.StatusCode == StatusCodes.Status413PayloadTooLarge && !context.Response.HasStarted)
        {
            // Posé après la gestion des erreurs : sans cette capture, le dépassement de la limite sortirait en 500.
            context.Response.StatusCode = StatusCodes.Status413PayloadTooLarge;
            await context.RequestServices.GetRequiredService<IProblemDetailsService>().WriteAsync(new ProblemDetailsContext
            {
                HttpContext = context,
                ProblemDetails = ApiProblem.Of(StatusCodes.Status413PayloadTooLarge, ErrorCodes.BadRequest, "Corps de requête trop gros."),
            });
        }
    }

    internal static bool IsLimited(PathString path) =>
        path.Equals("/api/client-errors", StringComparison.OrdinalIgnoreCase) || path.Equals("/api/csp-reports", StringComparison.OrdinalIgnoreCase);
}

public static class SecurityPipelineExtensions
{
    public static WebApplication UseInSecondsOriginCheck(this WebApplication app)
    {
        ArgumentNullException.ThrowIfNull(app);
        return (WebApplication)app.UseMiddleware<OriginCheckMiddleware>();
    }

    public static WebApplication UseInSecondsPublicBodyLimit(this WebApplication app)
    {
        ArgumentNullException.ThrowIfNull(app);
        return (WebApplication)app.UseMiddleware<PublicBodyLimitMiddleware>();
    }
}
