using Microsoft.AspNetCore.Mvc;
using Microsoft.OpenApi;

namespace InSeconds.Api.Testing.ApiDocs;

/// <summary>
/// Documents OpenAPI de l'hôte de test (un client NSwag par module côté front, généré depuis ces
/// documents). Servis seulement ici, jamais par l'API de prod (S9). Un document par module, filtré sur
/// le préfixe de ses routes ; <c>/openapi/players.json</c> pour le module Players, <c>/openapi/catalogue.json</c> pour
/// Catalogue, <c>/openapi/daily.json</c> pour Daily, <c>/openapi/social.json</c> pour Social, <c>/openapi/playlists.json</c> pour Playlists, <c>/openapi/live.json</c> pour Live, <c>/openapi/notifications.json</c> pour Notifications, <c>/openapi/admin.json</c> pour le suivi des tâches, l'état du système et les réglages. Les documents sauvegardés pour le front sont <c>openapi/players.json</c>, <c>openapi/catalogue.json</c>, <c>openapi/daily.json</c>, <c>openapi/social.json</c>, <c>openapi/playlists.json</c>, <c>openapi/live.json</c>, <c>openapi/notifications.json</c> et <c>openapi/admin.json</c>
/// (cf. CLAUDE.md du back).
/// </summary>
public static class OpenApiDocuments
{
    public const string Players = "players";
    public const string Catalogue = "catalogue";
    public const string Daily = "daily";
    public const string Social = "social";
    public const string Playlists = "playlists";
    public const string Live = "live";
    public const string Notifications = "notifications";
    public const string Admin = "admin";

    public static IServiceCollection AddOpenApiDocuments(this IServiceCollection services)
    {
        // Les routes admin de Players : la modération des pseudos et les droits (`api/admin/accounts`) et la liste des comptes inscrits (`api/admin/players`, l'identité seule).
        AddModuleDocument(services, Players, tag: "Players", "api/players", "api/admin/accounts", "api/admin/players");
        // Deux préfixes : la recherche publique, et les routes admin du pool.
        AddModuleDocument(services, Catalogue, tag: "Catalogue", "api/catalogue", "api/admin/catalogue");
        // Le jeu du jour et ses routes admin (défi du jour, stats, tableau de bord, historique, cooldown, parties et série des comptes).
        AddModuleDocument(services, Daily, tag: "Daily", "api/daily", "api/admin/daily");
        // Les groupes entre amis (Social) : le classement et les invitations en font partie, et les routes admin de modération des groupes.
        AddModuleDocument(services, Social, tag: "Social", "api/social", "api/admin/social");
        // Les défis sur playlist (Playlists) : la création, puis le jeu, et l'écran Playlists de l'admin.
        AddModuleDocument(services, Playlists, tag: "Playlists", "api/playlists", "api/admin/playlists");
        // Le live en test (Live) : le train et ses actions.
        AddModuleDocument(services, Live, tag: "Live", "api/live", "api/admin/live");
        // Les notifications sur le téléphone (Notifications) : les réglages de l'appareil et la liste des abonnés de l'admin.
        AddModuleDocument(services, Notifications, tag: "Notifications", "api/notifications", "api/admin/notifications");
        // L'infrastructure, pas un module : le suivi des tâches planifiées, l'état du système (commit de l'API, dernière sauvegarde) et l'écran Réglages.
        AddModuleDocument(services, Admin, tag: "Admin", "api/admin/jobs", "api/admin/system", "api/admin/settings");
        return services;
    }

    public static IEndpointRouteBuilder MapOpenApiDocuments(this IEndpointRouteBuilder routes)
    {
        routes.MapOpenApi();
        return routes;
    }

    /// <summary>
    /// Dans un corps de requête, une propriété qui peut être nulle (<c>string? Pseudo</c>) est facultative :
    /// le client généré n'oblige pas à l'envoyer. Dans une réponse, elle reste présente (nulle ou non).
    /// </summary>
    private static void MakeNullableRequestPropertiesOptional(OpenApiDocument document)
    {
        var requestSchemas = document.Paths.Values
            .SelectMany(path => (IEnumerable<OpenApiOperation>?)path.Operations?.Values ?? [])
            .Select(operation => operation.RequestBody?.Content is { } content && content.TryGetValue("application/json", out var json) ? json.Schema : null)
            .OfType<OpenApiSchemaReference>()
            .Select(reference => reference.Reference.Id)
            .OfType<string>()
            .ToHashSet(StringComparer.Ordinal);

        foreach (var name in requestSchemas)
        {
            if (document.Components?.Schemas is not { } schemas || !schemas.TryGetValue(name, out var found) || found is not OpenApiSchema { Required: { } required, Properties: { } properties })
                continue;
            foreach (var (property, schema) in properties)
                if (schema.Type is { } type && type.HasFlag(JsonSchemaType.Null))
                    required.Remove(property);
        }
    }

    private static void AddModuleDocument(IServiceCollection services, string name, string tag, params string[] routePrefixes) =>
        services.AddOpenApi(name, options =>
        {
            options.ShouldInclude = description =>
                routePrefixes.Any(prefix => description.RelativePath?.StartsWith(prefix, StringComparison.OrdinalIgnoreCase) == true);

            // Le document ne doit pas dépendre de l'adresse où il a été lu.
            options.AddDocumentTransformer((document, _, _) =>
            {
                document.Info = new OpenApiInfo { Title = $"InSeconds · {tag}", Version = "v2" };
                document.Servers = [];
                MakeNullableRequestPropertiesOptional(document);
                return Task.CompletedTask;
            });

            // .NET décrit un entier comme "integer ou string" avec un motif : le client généré doit avoir un nombre
            // (et un entier nullable, comme l'année d'un morceau, reste nullable). Sauf le « status » d'un ProblemDetails,
            // que le client des joueurs génère déjà en nombre : son schéma ne change pas.
            options.AddSchemaTransformer((schema, context, _) =>
            {
                if (schema.Type is { } type && type.HasFlag(JsonSchemaType.Integer))
                {
                    var isProblemDetails = context.JsonPropertyInfo?.DeclaringType is { } owner && typeof(ProblemDetails).IsAssignableFrom(owner);
                    schema.Type = type.HasFlag(JsonSchemaType.Null) && !isProblemDetails ? JsonSchemaType.Integer | JsonSchemaType.Null : JsonSchemaType.Integer;
                    schema.Pattern = null;
                }

                // Même chose pour un décimal (durées en secondes, moyennes) : un nombre, jamais « nombre ou texte ».
                if (schema.Type is { } number && number.HasFlag(JsonSchemaType.Number))
                {
                    schema.Type = number.HasFlag(JsonSchemaType.Null) ? JsonSchemaType.Number | JsonSchemaType.Null : JsonSchemaType.Number;
                    schema.Pattern = null;
                }

                return Task.CompletedTask;
            });

            options.AddOperationTransformer((operation, _, _) =>
            {
                // Un seul tag par module : NSwag en tire un seul client (PlayersClient). Les titres et
                // descriptions que Wolverine déduit de la route n'apportent rien.
                operation.Tags = new HashSet<OpenApiTagReference> { new(tag) };
                operation.Summary = null;
                operation.Description = null;

                // Wolverine déclare un 404 sans schéma sur presque toutes ses routes : une réponse que
                // l'API ne renvoie pas. Seul un 404 ProblemDetails déclaré (ProducesResponseType) reste.
                if (operation.Responses is { } responses
                    && responses.TryGetValue("404", out var notFound)
                    && notFound.Content?.ContainsKey("application/problem+json") != true)
                    responses.Remove("404");

                // Une 204 n'a pas de corps.
                if (operation.Responses is { } all && all.TryGetValue("204", out var noContent) && noContent is OpenApiResponse empty)
                    empty.Content = null;

                return Task.CompletedTask;
            });
        });
}
