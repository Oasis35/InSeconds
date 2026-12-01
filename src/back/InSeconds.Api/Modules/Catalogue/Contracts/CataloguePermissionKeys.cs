namespace InSeconds.Api.Modules.Catalogue.Contracts;

/// <summary>Les droits que Catalogue déclare (table <c>players.account_permissions</c>, clé <c>module.nom</c>).</summary>
public static class CataloguePermissionKeys
{
    /// <summary>Le contributeur : propose des morceaux au sas « À valider » (le droit seul, sans écran ni route pour l'instant).</summary>
    public const string Contribute = "catalogue.contribute";
}
