using System.Globalization;
using System.Net;

namespace InSeconds.Api.Modules.Players.Email;

/// <param name="SignedInAt">Instant de la connexion, affiché à l'heure de Paris.</param>
/// <param name="DeviceLabel">Navigateur et système (« Chrome · Android »), <c>null</c> s'ils n'ont pas été reconnus.</param>
/// <param name="ProfileUrl">Page du profil, où se trouvent les appareils connectés.</param>
public sealed record NewSignInEmail(DateTimeOffset SignedInAt, string? DeviceLabel, string ProfileUrl);

/// <summary>L'alerte d'une connexion à un compte existant, sujet et gabarit (<c>new-sign-in.html</c>).</summary>
public sealed class NewSignInEmailComposer : IEmailComposer<NewSignInEmail>
{
    public const string Subject = "Nouvelle connexion à ton compte IN//SECONDS";

    private static readonly CultureInfo French = CultureInfo.GetCultureInfo("fr-FR");

    public ComposedEmail Compose(NewSignInEmail model) =>
        new(Subject, EmailTemplateRenderer.Render(
            "new-sign-in",
            new Dictionary<string, string>
            {
                ["SIGNED_IN_AT"] = WebUtility.HtmlEncode(Format(model.SignedInAt)),
                // Tiré du User-Agent, donc du client : encodé.
                ["DEVICE"] = WebUtility.HtmlEncode(model.DeviceLabel ?? "Appareil non reconnu"),
                ["PROFILE_URL"] = WebUtility.HtmlEncode(model.ProfileUrl),
            }));

    /// <summary>« 24 décembre 2026 à 07:41 (heure de Paris) » ; en UTC si le fuseau manque à l'image.</summary>
    private static string Format(DateTimeOffset at)
    {
        var paris = TimeZoneInfo.TryFindSystemTimeZoneById("Europe/Paris", out var zone);
        var local = paris ? TimeZoneInfo.ConvertTime(at, zone!) : at.ToUniversalTime();
        return local.ToString("d MMMM yyyy 'à' HH:mm", French) + (paris ? " (heure de Paris)" : " (UTC)");
    }
}
