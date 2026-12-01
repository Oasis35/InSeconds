using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Players.Contracts;

namespace InSeconds.Api.Modules.Catalogue.Application;

/// <summary>Les droits de Catalogue : le contributeur.</summary>
public sealed class CataloguePermissionDeclaration : IPermissionDeclaration
{
    public IReadOnlyList<PermissionDefinition> Permissions { get; } = [new(CataloguePermissionKeys.Contribute)];
}
