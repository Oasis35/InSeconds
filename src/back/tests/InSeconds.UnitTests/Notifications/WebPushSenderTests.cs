using System.Buffers.Text;
using System.Net;
using System.Security.Cryptography;
using InSeconds.Api.Modules.Notifications.Application;
using InSeconds.UnitTests.Support;

namespace InSeconds.UnitTests.Notifications;

/// <summary>L'envoi réel, jusqu'au transport : chiffrement, signature, et ce que dit chaque réponse du service.</summary>
public class WebPushSenderTests
{
    [Theory]
    [InlineData(HttpStatusCode.Created, PushResult.Sent)]
    [InlineData(HttpStatusCode.Gone, PushResult.Gone)]
    [InlineData(HttpStatusCode.NotFound, PushResult.Gone)]
    [InlineData(HttpStatusCode.TooManyRequests, PushResult.Failed)]
    [InlineData(HttpStatusCode.InternalServerError, PushResult.Failed)]
    public async Task LaReponseDuServiceDitQuoiFaireDeLAbonnement(HttpStatusCode status, PushResult expected)
    {
        var service = new PushService(status);
        using var http = new HttpClient(service);
        var logger = new CapturingLogger<WebPushSender>();
        using var browser = ECDiffieHellman.Create(ECCurve.NamedCurves.nistP256);
        using var server = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        var serverKey = server.ExportParameters(includePrivateParameters: true);
        var target = new PushTarget(
            "https://fcm.googleapis.com/send/x", Point(browser.ExportParameters(false).Q), Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(16)));

        var result = await new WebPushSender(http, logger).SendAsync(
            target, "{\"notification\":{}}", new VapidSecrets(Point(serverKey.Q), Base64Url.EncodeToString(serverKey.D!)), TimeSpan.FromHours(1), TestContext.Current.CancellationToken);

        Assert.Equal(expected, result);
        Assert.Equal("aes128gcm", service.Encoding);
        Assert.NotNull(service.Authorization);
        // L'adresse d'un abonnement et ses clés sont des secrets : jamais dans un journal.
        Assert.All(logger.Entries, entry => Assert.DoesNotContain(
            new[] { target.Endpoint, target.P256dh, target.Auth }, secret => entry.Message.Contains(secret, StringComparison.Ordinal)));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task SansReseau_LEnvoiEstUnEchec_JournaliseSansSecret_LAbonnementReste(bool timeout)
    {
        var logger = new CapturingLogger<WebPushSender>();
        using var http = new HttpClient(new StubHttpHandler((_, _) => throw (timeout ? new TaskCanceledException() : new HttpRequestException("https://fcm.googleapis.com/send/x"))));
        var (target, keys) = Subscription();

        var result = await new WebPushSender(http, logger).SendAsync(target, "{}", keys, TimeSpan.FromHours(1), TestContext.Current.CancellationToken);

        // « Failed » et pas « Gone » : une panne ne supprime jamais un abonnement.
        Assert.Equal(PushResult.Failed, result);
        var entry = Assert.Single(logger.Entries);
        Assert.DoesNotContain(target.Endpoint, entry.Message, StringComparison.Ordinal);
        Assert.Null(entry.Exception);
    }

    [Fact]
    public async Task LAnnulationParLAppelant_EstRelancee()
    {
        using var cancel = new CancellationTokenSource();
        await cancel.CancelAsync();
        // Comme le vrai transport : la demande annulée lève.
        using var http = new HttpClient(new StubHttpHandler((_, ct) =>
        {
            ct.ThrowIfCancellationRequested();
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.Created));
        }));
        var (target, keys) = Subscription();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() =>
            new WebPushSender(http, new CapturingLogger<WebPushSender>()).SendAsync(target, "{}", keys, TimeSpan.FromHours(1), cancel.Token));
    }

    private static (PushTarget, VapidSecrets) Subscription()
    {
        using var browser = ECDiffieHellman.Create(ECCurve.NamedCurves.nistP256);
        using var server = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        var serverKey = server.ExportParameters(includePrivateParameters: true);
        return (
            new PushTarget("https://fcm.googleapis.com/send/x", Point(browser.ExportParameters(false).Q), Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(16))),
            new VapidSecrets(Point(serverKey.Q), Base64Url.EncodeToString(serverKey.D!)));
    }

    private static string Point(ECPoint point) => Base64Url.EncodeToString([0x04, .. point.X!, .. point.Y!]);

    private sealed class PushService(HttpStatusCode status) : HttpMessageHandler
    {
        public string? Encoding { get; private set; }

        public string? Authorization { get; private set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Encoding = request.Content?.Headers.ContentEncoding.SingleOrDefault();
            Authorization = request.Headers.Authorization?.Scheme;
            return Task.FromResult(new HttpResponseMessage(status));
        }
    }
}
