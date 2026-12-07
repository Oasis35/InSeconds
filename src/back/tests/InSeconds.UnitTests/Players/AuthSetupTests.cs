using InSeconds.Api.Modules.Players.Auth;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;

namespace InSeconds.UnitTests.Players;

/// <summary>Le cookie est <c>Secure</c> sauf en HTTP local : un environnement inattendu ne doit jamais l'affaiblir (piège 7).</summary>
public class AuthSetupTests
{
    [Theory]
    [InlineData("Production")]
    [InlineData("Staging")]
    [InlineData("Preprod")]
    [InlineData("Demo")]
    [InlineData("")]
    public void Piege7_EnvironnementPublicOuInconnu_CookieSecureEtPrefixeHost(string name)
    {
        var environment = new FakeEnvironment(name);

        Assert.True(AuthSetup.UsesSecureCookie(environment));
        Assert.Equal("__Host-inseconds", AuthSetup.CookieName(environment));
    }

    [Theory]
    [InlineData("Development")]
    [InlineData("Testing")]
    public void Piege7_HttpLocal_CookieSansSecure(string name)
    {
        var environment = new FakeEnvironment(name);

        Assert.False(AuthSetup.UsesSecureCookie(environment));
        Assert.Equal("inseconds", AuthSetup.CookieName(environment));
    }

    private sealed class FakeEnvironment(string name) : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = name;
        public string ApplicationName { get; set; } = "InSeconds.Api";
        public string ContentRootPath { get; set; } = string.Empty;
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }
}
