using FluentValidation;
using InSeconds.Api.Infrastructure.Hosting;
using InSeconds.Infrastructure.Http;
using InSeconds.Infrastructure.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;
using Wolverine.Http;

namespace InSeconds.Api.Infrastructure.Errors;

/// <summary>
/// Erreur remontée par le front (<c>ErrorReportingService</c>) : <c>Source</c> =
/// <c>js</c> (exception JavaScript non gérée), <c>http</c> (appel API en échec réseau ou 5xx) ou
/// <c>csp</c> (violation de la Content-Security-Policy du front).
/// <c>RelatedTraceId</c> = code d'erreur renvoyé par l'API dans le ProblemDetails, quand il existe,
/// pour relier les deux côtés. <c>AppVersion</c> = date de build du front
/// (<c>DEPLOYED_AT</c>, absente hors image Docker), pour repérer un onglet resté sur une ancienne version ;
/// <c>Online</c> = <c>navigator.onLine</c> au moment de l'erreur, pour séparer une coupure chez le joueur
/// d'une panne chez nous. <c>Level</c> = <c>warning</c> pour un diagnostic qui n'est pas une panne (le lecteur a dû calculer sa
/// waveform dans le navigateur) ; absent ou autre : une erreur. Facultatifs : un front plus ancien encore en cache peut appeler sans eux.
/// </summary>
public sealed record ClientErrorReport(
    string Source,
    string Message,
    string? Stack,
    string? Url,
    int? HttpStatus,
    string? RelatedTraceId,
    string? AppVersion = null,
    bool? Online = null,
    string? Level = null);

/// <summary>Endpoint public : bornes strictes, pour qu'un client ne puisse pas écrire des journaux géants.</summary>
public sealed class ClientErrorReportValidator : AbstractValidator<ClientErrorReport>
{
    public static readonly string[] AllowedSources = ["js", "http", "csp"];
    public static readonly string[] AllowedLevels = ["error", "warning"];

    public ClientErrorReportValidator()
    {
        RuleFor(x => x.Source).Must(s => AllowedSources.Contains(s));
        RuleFor(x => x.Message).NotEmpty().MaximumLength(1000);
        RuleFor(x => x.Stack).MaximumLength(8000);
        RuleFor(x => x.Url).MaximumLength(500);
        RuleFor(x => x.HttpStatus).InclusiveBetween(0, 599).When(x => x.HttpStatus is not null);
        RuleFor(x => x.RelatedTraceId).MaximumLength(64);
        RuleFor(x => x.AppVersion).MaximumLength(40);
        RuleFor(x => x.Level).Must(l => AllowedLevels.Contains(l!)).When(x => x.Level is not null);
    }
}

public static class ReportClientErrorEndpoint
{
    /// <summary>Séparateur des lignes de la pile une fois aplatie.</summary>
    internal const char StackLineSeparator = '|';

    /// <summary>
    /// Public (un visiteur sans compte peut aussi rencontrer une erreur), limité par IP, hors OpenAPI :
    /// appelé par <c>ErrorReportingService</c>, pas par le client généré. Journalisé en Error, comme une
    /// exception de l'API, pour remonter dans les mêmes alertes. L'appareil est le libellé grossier tiré
    /// du <c>User-Agent</c> de cette requête (<see cref="DeviceLabel"/>), jamais l'en-tête brut.
    /// </summary>
    [WolverinePost("/api/client-errors")]
    [EnableRateLimiting(RateLimitPolicies.ClientErrorReport)]
    [ExcludeFromDescription]
    [EmptyResponse]
    public static void Post(ClientErrorReport report, HttpRequest request, ILogger<ClientErrorReport> logger)
    {
        // Tous les champs viennent du navigateur : retours à la ligne neutralisés, pour qu'un client ne
        // puisse pas écrire de fausses lignes dans les journaux texte. Jamais de query string ni de
        // fragment (jeton de lien magique, recherche tapée), même si un client en envoie une.
        var source = ToSingleLine(report.Source, ' ')!;
        var url = ToSingleLine(LinkSecrets.Paths.Mask(WithoutQuery(report.Url)), ' ');
        // Un message ou une pile peut citer une adresse entière (erreur du routeur) : les codes de lien y sont masqués aussi.
        var message = ToSingleLine(LinkSecrets.Paths.MaskText(report.Message), ' ')!;
        var traceId = ToSingleLine(report.RelatedTraceId, ' ');
        var appVersion = ToSingleLine(report.AppVersion, ' ');
        var device = DeviceLabel.From(request.Headers.UserAgent);
        var stack = ToSingleLine(LinkSecrets.Paths.MaskText(report.Stack), StackLineSeparator);
        if (report.Level == "warning")
            ClientErrorLog.ClientWarning(logger, source, url, message, report.HttpStatus, traceId, appVersion, report.Online, device, stack);
        else
            ClientErrorLog.ClientError(logger, source, url, message, report.HttpStatus, traceId, appVersion, report.Online, device, stack);
    }

    /// <summary>
    /// Une seule ligne : les fins de ligne (dont U+2028, U+2029 et U+0085) deviennent <paramref name="separator"/>, tout autre caractère de contrôle
    /// (échappement ESC, NUL...) une espace : un client ne peut ni forger de fausses lignes ni glisser une séquence de terminal dans les journaux.
    /// </summary>
    internal static string? ToSingleLine(string? value, char separator) =>
        value is null
            ? null
            : string.Create(value.Length, (value, separator), static (span, state) =>
            {
                for (var i = 0; i < span.Length; i++)
                {
                    var c = state.value[i];
                    span[i] = c is '\r' or '\n' or '\u2028' or '\u2029' or '\u0085' ? state.separator : char.IsControl(c) ? ' ' : c;
                }
            });

    internal static string? WithoutQuery(string? url)
    {
        if (url is null)
            return null;
        var cut = url.IndexOfAny(['?', '#']);
        return cut < 0 ? url : url[..cut];
    }
}

/// <summary>
/// Identifiant et champs stables, avec <c>AppVersion</c>,
/// <c>Online</c> et <c>Device</c> : les tableaux de bord (qui cherchent « Erreur front ») les lisent. L'identité du joueur vient du scope posé par <c>PlayerTelemetryMiddleware</c>.
/// </summary>
internal static partial class ClientErrorLog
{
    [LoggerMessage(EventId = 1101, Level = LogLevel.Warning,
        Message = "Avertissement front ({Source}) sur {Url} : {ClientMessage} (HTTP {HttpStatus}, trace liée {RelatedTraceId}, version {AppVersion}, en ligne {Online}, appareil {Device}) - stack : {ClientStack}")]
    public static partial void ClientWarning(ILogger logger, string source, string? url, string clientMessage,
        int? httpStatus, string? relatedTraceId, string? appVersion, bool? online, string? device, string? clientStack);

    [LoggerMessage(EventId = 1100, Level = LogLevel.Error,
        Message = "Erreur front ({Source}) sur {Url} : {ClientMessage} (HTTP {HttpStatus}, trace liée {RelatedTraceId}, version {AppVersion}, en ligne {Online}, appareil {Device}) - stack : {ClientStack}")]
    public static partial void ClientError(ILogger logger, string source, string? url, string clientMessage,
        int? httpStatus, string? relatedTraceId, string? appVersion, bool? online, string? device, string? clientStack);
}
