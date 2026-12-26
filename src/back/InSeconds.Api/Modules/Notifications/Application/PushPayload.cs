using System.Text.Json;

namespace InSeconds.Api.Modules.Notifications.Application;

/// <summary>Ce qui part vers un appareil, et combien de temps le service a pour le remettre.</summary>
public static class PushPayload
{
    /// <summary>Un message non remis au bout de 6 heures n'a plus de sens.</summary>
    public static readonly TimeSpan MaxTimeToLive = TimeSpan.FromHours(6);

    /// <summary>
    /// Jamais au-delà de minuit UTC du jour de jeu : le défi est alors clos, « ta série est en danger » serait faux. Zéro ou moins : trop tard.
    /// </summary>
    public static TimeSpan TimeToLive(DateOnly day, DateTimeOffset now)
    {
        var left = new DateTimeOffset(day.AddDays(1).ToDateTime(TimeOnly.MinValue), TimeSpan.Zero) - now;
        return left < MaxTimeToLive ? left : MaxTimeToLive;
    }

    /// <summary>
    /// La forme qu'attend le service worker d'Angular (<c>ngsw</c>) : il affiche la notification et ouvre la page au toucher.
    /// <c>renotify</c> : sans lui, un message qui remplace celui de la veille resté affiché arrive sans son ni vibration.
    /// </summary>
    public static string Of(string title, string body, string path, string tag) => JsonSerializer.Serialize(new
    {
        notification = new
        {
            title,
            body,
            icon = "/icons/icon-192.png",
            badge = "/icons/badge-96.png",
            tag,
            renotify = true,
            data = new { onActionClick = new { @default = new { operation = "navigateLastFocusedOrOpen", url = path } } },
        },
    });
}
