using System.Net;
using System.Text;
using InSeconds.MusicBrainz;
using MetaBrainz.MusicBrainz;
using Microsoft.Extensions.DependencyInjection;

namespace InSeconds.UnitTests.MusicBrainz;

/// <summary>Le client MusicBrainz face à des réponses écrites à la main (forme de <c>/ws/2/isrc/{isrc}?fmt=json</c>).</summary>
public class MusicBrainzClientTests
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private readonly List<HttpRequestMessage> _requests = [];

    private IRecordingLookup Client(HttpStatusCode status, string body) => Client((status, body));

    /// <summary>Le client face à ces réponses, dans l'ordre ; la dernière se répète.</summary>
    private IRecordingLookup Client(params (HttpStatusCode Status, string Body)[] answers)
    {
        var services = new ServiceCollection().AddLogging();
        services.AddMusicBrainz();
        // La pause entre requêtes est globale à la bibliothèque, posée par AddMusicBrainz : retirée pour les tests.
        Query.DelayBetweenRequests = 0;
        services.ReplaceMusicBrainzHttpHandler(_ => new Handler(_requests, answers));
        return services.BuildServiceProvider().GetRequiredService<IRecordingLookup>();
    }

    // Réponse réelle de MusicBrainz pour « Dancing Queen » (23/12/2026), réduite : un original et une réédition.
    [Fact]
    public async Task GardeLaPlusAncienneDateEtLePays_EtDitQuiAppelle()
    {
        var client = Client(HttpStatusCode.OK, """
            {"isrc":"SEAYD7601020","recordings":[
              {"id":"f1b31f80-f59f-4ddb-9333-6805a21a55b3","title":"Dancing Queen","first-release-date":"2023-12-01",
               "artist-credit":[{"name":"ABBA","joinphrase":"","artist":{"id":"d87e52c5-bb8d-4da8-b941-9f4928627dc8","name":"ABBA","sort-name":"ABBA","country":"SE","type":"Group"}}]},
              {"id":"a502f559-f70c-4e0d-a5e5-e0cc319d0bd7","title":"Dancing Queen","first-release-date":"1976-08-15",
               "artist-credit":[{"name":"ABBA","joinphrase":"","artist":{"id":"d87e52c5-bb8d-4da8-b941-9f4928627dc8","name":"ABBA","sort-name":"ABBA","country":"SE","type":"Group"}}]}]}
            """);

        var lookup = await client.LookupAsync("SEAYD7601020", Ct);

        // La fiche est celle de l'enregistrement le plus ancien.
        Assert.Equal(new RecordingLookup.Found(1976, "SE", Guid.Parse("a502f559-f70c-4e0d-a5e5-e0cc319d0bd7")), lookup);
        var request = Assert.Single(_requests);
        Assert.Contains("/ws/2/isrc/SEAYD7601020", request.RequestUri!.AbsoluteUri, StringComparison.Ordinal);
        Assert.Contains("artist-credits", request.RequestUri.Query, StringComparison.Ordinal);
        Assert.Contains("work-rels", request.RequestUri.Query, StringComparison.Ordinal);
        Assert.Contains("contact@inseconds.cc", request.Headers.UserAgent.ToString(), StringComparison.Ordinal);
    }

    // XW (« le monde ») et XE (« l'Europe ») ne sont pas des pays ; le second crédit (l'invité) ne compte pas.
    [Theory]
    [InlineData("XW", "FR", "FR")]
    [InlineData("XE", null, null)]
    [InlineData("XK", null, "XK")]
    public async Task LePays_EstCeluiDuPremierArtiste_EtUnVraiPays(string first, string? otherRecording, string? expected)
    {
        var second = otherRecording is null ? "" : $$$$"""
            ,{"id":"a502f559-f70c-4e0d-a5e5-e0cc319d0bd7","title":"T","artist-credit":[
              {"name":"A","joinphrase":" & ","artist":{"id":"d87e52c5-bb8d-4da8-b941-9f4928627dc8","name":"A","country":"{{{{otherRecording}}}}"}},
              {"name":"B","joinphrase":"","artist":{"id":"d87e52c5-bb8d-4da8-b941-9f4928627dc9","name":"B","country":"US"}}]}
            """;
        var client = Client(HttpStatusCode.OK, $$$$"""
            {"isrc":"SEAYD7601020","recordings":[{"id":"f1b31f80-f59f-4ddb-9333-6805a21a55b3","title":"T","artist-credit":[
              {"name":"A","joinphrase":"","artist":{"id":"d87e52c5-bb8d-4da8-b941-9f4928627dc8","name":"A","country":"{{{{first}}}}"}}]}{{{{second}}}}]}
            """);

        var lookup = await client.LookupAsync("SEAYD7601020", Ct);

        // Ni date ni pays : il reste la fiche.
        var found = Assert.IsType<RecordingLookup.Found>(lookup);
        Assert.Null(found.Year);
        Assert.Equal(expected, found.Country);
    }

    // La reprise et le live sont des attributs de la relation « performance » vers l'œuvre ; la fiche retenue est celle
    // qui la porte, même plus récente qu'un doublon sans relation.
    [Fact]
    public async Task LaRepriseEtLeLive_SeLisentSurLaRelationVersLOeuvre()
    {
        var client = Client(HttpStatusCode.OK, """
            {"isrc":"USSM10104708","recordings":[
              {"id":"f1b31f80-f59f-4ddb-9333-6805a21a55b3","title":"T","first-release-date":"1990"},
              {"id":"a502f559-f70c-4e0d-a5e5-e0cc319d0bd7","title":"T","first-release-date":"2001","relations":[
                {"type":"performance","type-id":"a3005666-a872-32c3-ad06-98af558e99b0","target-type":"work","direction":"forward",
                 "attributes":["cover","live"],"work":{"id":"d87e52c5-bb8d-4da8-b941-9f4928627dc8","title":"T"}}]}]}
            """);

        var found = Assert.IsType<RecordingLookup.Found>(await client.LookupAsync("USSM10104708", Ct));

        Assert.Equal(Guid.Parse("a502f559-f70c-4e0d-a5e5-e0cc319d0bd7"), found.RecordingId);
        Assert.True(found.IsCover);
        Assert.True(found.IsLive);
    }

    [Fact]
    public async Task UnCodeSansEnregistrement_NestPasTrouve() =>
        Assert.IsType<RecordingLookup.NotFound>(await Client(HttpStatusCode.OK, """{"isrc":"SEAYD7601020","recordings":[]}""").LookupAsync("SEAYD7601020", Ct));

    [Theory]
    [InlineData(HttpStatusCode.NotFound, typeof(RecordingLookup.NotFound))]
    [InlineData(HttpStatusCode.BadRequest, typeof(RecordingLookup.NotFound))]
    [InlineData(HttpStatusCode.ServiceUnavailable, typeof(RecordingLookup.Unavailable))]
    public async Task UneErreur_EstUneAbsenceOuUnePanne(HttpStatusCode status, Type expected) =>
        Assert.IsType(expected, await Client(status, """{"error":"x"}""").LookupAsync("SEAYD7601020", Ct));

    // MusicBrainz refuse (503) quand le rythme dépasse sa limite : un seul nouvel essai.
    [Fact]
    public async Task UnRefusPassager_EstRedemandeUneFois()
    {
        var client = Client(
            (HttpStatusCode.ServiceUnavailable, """{"error":"x"}"""),
            (HttpStatusCode.OK, """{"isrc":"SEAYD7601020","recordings":[{"id":"f1b31f80-f59f-4ddb-9333-6805a21a55b3","title":"T","first-release-date":"1976"}]}"""));

        var found = Assert.IsType<RecordingLookup.Found>(await client.LookupAsync("SEAYD7601020", Ct));

        Assert.Equal(1976, found.Year);
        Assert.Equal(2, _requests.Count);
    }

    [Fact]
    public async Task UnRefusQuiDure_EstUnePanne_ApresDeuxEssais()
    {
        var client = Client(HttpStatusCode.ServiceUnavailable, """{"error":"x"}""");

        Assert.IsType<RecordingLookup.Unavailable>(await client.LookupAsync("SEAYD7601020", Ct));
        Assert.Equal(2, _requests.Count);
    }

    [Fact]
    public void LesRequetes_SontEspaceesDePlusDUneSeconde()
    {
        new ServiceCollection().AddMusicBrainz();

        Assert.Equal(1.2, Query.DelayBetweenRequests);
    }

    [Fact]
    public async Task UneReponseIllisible_EstUnePanne_MaisLAnnulationDeLAppelantRemonte()
    {
        Assert.IsType<RecordingLookup.Unavailable>(await Client(HttpStatusCode.OK, "pas du JSON").LookupAsync("SEAYD7601020", Ct));

        using var cancelled = new CancellationTokenSource();
        await cancelled.CancelAsync();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(
            () => Client(HttpStatusCode.OK, "{}").LookupAsync("SEAYD7601020", cancelled.Token));
    }

    private sealed class Handler(List<HttpRequestMessage> requests, (HttpStatusCode Status, string Body)[] answers) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            requests.Add(request);
            var (status, body) = answers[Math.Min(requests.Count, answers.Length) - 1];
            return Task.FromResult(new HttpResponseMessage(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") });
        }
    }
}
