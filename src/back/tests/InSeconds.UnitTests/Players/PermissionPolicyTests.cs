using System.Security.Claims;
using InSeconds.Api.Modules.Players.Application;
using InSeconds.Api.Modules.Players.Auth;
using InSeconds.Api.Modules.Players.Contracts;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Authorization.Infrastructure;
using Microsoft.Extensions.Options;

namespace InSeconds.UnitTests.Players;

public class PermissionPolicyTests
{
    private static readonly PermissionPolicyProvider Provider = new(Options.Create(new AuthorizationOptions()));

    [Fact]
    public async Task UneClePeutFabriquerSaPolicy_QuiExigeLeClaimDuDroit()
    {
        var policy = await Provider.GetPolicyAsync(PermissionPolicyProvider.Prefix + "players.tester");

        Assert.NotNull(policy);
        var requirement = Assert.Single(policy.Requirements.OfType<ClaimsAuthorizationRequirement>());
        Assert.Equal(PlayerPermissionKeys.ClaimType, requirement.ClaimType);
        Assert.Equal(["players.tester"], requirement.AllowedValues);
        Assert.Contains(policy.Requirements, r => r is DenyAnonymousAuthorizationRequirement);
    }

    [Fact]
    public async Task UnePolicyQuiNEstPasUnDroit_RestePourLeFournisseurParDefaut()
    {
        Assert.Null(await Provider.GetPolicyAsync("inconnue"));
    }

    [Fact]
    public void LAttribut_PointeVersLaPolicyDuDroit() =>
        Assert.Equal("permission:players.tester", new RequirePermissionAttribute("players.tester").Policy);

    [Fact]
    public void LeCatalogue_RefuseUneCleDeclareeDeuxFois() =>
        Assert.Throws<ArgumentException>(() =>
            new PermissionCatalogue([new PlayersPermissionDeclaration(), new PlayersPermissionDeclaration()]));

    [Fact]
    public void LeCatalogue_ReunitLesDroitsDeChaqueModule_EtRetrouveUneCle()
    {
        var catalogue = new PermissionCatalogue([new PlayersPermissionDeclaration(), new OtherModule()]);

        Assert.Equal(["catalogue.contribute", "players.admin", "players.tester"], catalogue.All.Select(d => d.Key));
        Assert.True(catalogue.Find("catalogue.contribute")!.Sensitive);
        Assert.Null(catalogue.Find("inconnu.droit"));
    }

    private sealed class OtherModule : IPermissionDeclaration
    {
        public IReadOnlyList<PermissionDefinition> Permissions { get; } = [new("catalogue.contribute", Sensitive: true)];
    }
}
