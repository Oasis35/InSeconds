using InSeconds.Infrastructure.Email;
using Microsoft.Extensions.Options;

namespace InSeconds.UnitTests.Infrastructure.Email;

public class RedirectingEmailSenderTests
{
    private readonly RecordingSender _inner = new();

    [Fact]
    public async Task Envoi_PartVersLAdresseDeRedirection_ObjetInchange()
    {
        await CreateSender().SendAsync("joueur@example.com", "Ton lien", "<html><body><p>Salut</p></body></html>", TestContext.Current.CancellationToken);

        var sent = Assert.Single(_inner.Sent);
        Assert.Equal("moi+staging@example.com", sent.To);
        Assert.Equal("Ton lien", sent.Subject);
    }

    [Fact]
    public async Task Envoi_RetireLAdresseDeReponse_EtGardeLesPiecesJointes()
    {
        var file = new EmailAttachment("diagnostic.txt", new byte[] { 1, 2 });

        await CreateSender().SendAsync(
            new EmailMessage("contact@example.com", "Signalement", "<p>Salut</p>", "joueur@example.com", [file]), TestContext.Current.CancellationToken);

        // « Répondre » depuis le staging n'écrit jamais à un vrai joueur : son adresse n'est plus que du texte dans le bandeau.
        var sent = Assert.Single(_inner.Sent);
        Assert.Equal("moi+staging@example.com", sent.To);
        Assert.Null(sent.ReplyTo);
        Assert.Contains("Réponse prévue vers : joueur@example.com", sent.HtmlBody);
        Assert.Same(file, Assert.Single(sent.Attachments!));
    }

    [Fact]
    public async Task Envoi_AjouteLeBandeauJusteApresBody_AvecLeDestinataireDOrigine()
    {
        await CreateSender().SendAsync("joueur@example.com", "Ton lien", "<html><body class=\"x\"><p>Salut</p></body></html>", TestContext.Current.CancellationToken);

        var html = Assert.Single(_inner.Sent).HtmlBody;
        Assert.StartsWith("<html><body class=\"x\"><div", html);
        Assert.Contains("joueur@example.com", html);
        Assert.Contains("<strong>DEV</strong>", html);
        Assert.EndsWith("<p>Salut</p></body></html>", html);
    }

    [Fact]
    public void Bandeau_SansBalisebody_EnTete()
    {
        Assert.Equal("[B]<p>Salut</p>", RedirectingEmailSender.InsertBanner("<p>Salut</p>", "[B]"));
    }

    [Fact]
    public void Bandeau_EchappeLeLibelleEtLAdresse()
    {
        var banner = RedirectingEmailSender.BuildBanner("<DEV>", "a&b@example.com");

        Assert.Contains("&lt;DEV&gt;", banner);
        Assert.Contains("a&amp;b@example.com", banner);
        Assert.DoesNotContain("Réponse prévue", banner);
        Assert.Contains("&lt;i&gt;@example.com", RedirectingEmailSender.BuildBanner("DEV", "a@example.com", "<i>@example.com"));
    }

    private RedirectingEmailSender CreateSender() =>
        new(_inner, Options.Create(new EmailRedirectOptions { To = "moi+staging@example.com" }));

    private sealed class RecordingSender : IEmailSender
    {
        public List<EmailMessage> Sent { get; } = [];

        public Task SendAsync(EmailMessage message, CancellationToken ct = default)
        {
            Sent.Add(message);
            return Task.CompletedTask;
        }
    }
}
