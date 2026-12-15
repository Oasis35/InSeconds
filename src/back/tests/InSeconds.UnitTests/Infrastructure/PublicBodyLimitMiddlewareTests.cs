using InSeconds.Api.Infrastructure.Security;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.Extensions.DependencyInjection;

namespace InSeconds.UnitTests.Infrastructure;

public class PublicBodyLimitMiddlewareTests
{
    [Theory]
    [InlineData("/api/client-errors", true)]
    [InlineData("/api/csp-reports", true)]
    [InlineData("/API/CLIENT-ERRORS", true)]
    [InlineData("/api/daily/start", false)]
    [InlineData("/api/client-errors/x", false)]
    public async Task PoseLaLimite_SeulementSurLesRoutesPubliques(string path, bool limited)
    {
        var feature = new BodySizeFeature();
        var context = Context(path, feature);

        await new PublicBodyLimitMiddleware(_ => Task.CompletedTask).InvokeAsync(context);

        Assert.Equal(limited ? PublicBodyLimitMiddleware.MaxBytes : null, feature.MaxRequestBodySize);
    }

    [Fact]
    public async Task CorpsTropGros_Rendu413_PasUn500()
    {
        var context = Context("/api/client-errors", new BodySizeFeature());

        await new PublicBodyLimitMiddleware(_ => throw new BadHttpRequestException("trop gros", StatusCodes.Status413PayloadTooLarge)).InvokeAsync(context);

        Assert.Equal(StatusCodes.Status413PayloadTooLarge, context.Response.StatusCode);
    }

    [Fact]
    public async Task AutreErreurDeRequete_Relancee()
    {
        var context = Context("/api/client-errors", new BodySizeFeature());

        await Assert.ThrowsAsync<BadHttpRequestException>(() =>
            new PublicBodyLimitMiddleware(_ => throw new BadHttpRequestException("mal formé", StatusCodes.Status400BadRequest)).InvokeAsync(context));
    }

    [Theory]
    [InlineData("Observe", OriginCheckMode.Observe)]
    [InlineData("enforce", OriginCheckMode.Enforce)]
    [InlineData("Off", OriginCheckMode.Off)]
    [InlineData("n'importe quoi", OriginCheckMode.Observe)]
    [InlineData("", OriginCheckMode.Observe)]
    public void ModeDuControleDOrigine_ValeurInconnue_RetombeSurObserve(string value, OriginCheckMode expected) =>
        Assert.Equal(expected, new OriginCheckOptions { Mode = value }.EffectiveMode);

    private static DefaultHttpContext Context(string path, BodySizeFeature feature)
    {
        var services = new ServiceCollection().AddProblemDetails().AddLogging().BuildServiceProvider();
        var context = new DefaultHttpContext { RequestServices = services };
        context.Request.Path = path;
        context.Response.Body = new MemoryStream();
        context.Features.Set<IHttpMaxRequestBodySizeFeature>(feature);
        return context;
    }

    private sealed class BodySizeFeature : IHttpMaxRequestBodySizeFeature
    {
        public bool IsReadOnly => false;

        public long? MaxRequestBodySize { get; set; }
    }
}
