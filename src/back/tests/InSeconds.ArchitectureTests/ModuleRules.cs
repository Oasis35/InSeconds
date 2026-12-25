using System.Reflection;

namespace InSeconds.ArchitectureTests;

/// <summary>
/// Le vocabulaire des règles de dépendance : quels modules sont des **noyaux** (Players, Catalogue : partagés, ils ne connaissent aucun mode)
/// et lesquels sont des **modes** de jeu (Daily : chacun s'appuie sur les noyaux et sur Gameplay, aucun ne voit un autre mode).
/// Un nouveau mode s'ajoute à <see cref="Modes"/> : toutes les règles le couvrent aussitôt.
/// </summary>
internal static class ModuleRules
{
    public const string ModulesNamespace = "InSeconds.Api.Modules";

    /// <summary>Les modes de jeu ; un nouveau mode s'ajoute ici.</summary>
    public static readonly string[] Modes = ["Daily", "Playlists", "Live"];

    /// <summary>Les noyaux : ils ne voient aucun mode, pas même par ses <c>Contracts</c>.</summary>
    public static readonly string[] Cores = ["Players", "Catalogue", "Social", "Notifications"];

    public static string Namespace(string module) => $"{ModulesNamespace}.{module}";

    /// <summary>
    /// Tout ce que contient un mode (domaine, application, persistance, contrats, sa classe de module), un type après l'autre. NetArchTest compare par préfixe : la racine d'un mode couvrirait aussi son dossier <c>Contracts</c>, d'où les types nommés.
    /// </summary>
    public static string[] TypesOf(Assembly api, string mode)
    {
        var root = Namespace(mode);
        return api.GetTypes()
            .Where(t => t.Namespace is not null && (t.Namespace == root || t.Namespace.StartsWith(root + ".", StringComparison.Ordinal)))
            .Select(t => t.FullName!)
            .Distinct()
            .ToArray();
    }
}
