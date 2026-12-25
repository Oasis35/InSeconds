namespace InSeconds.Api.Modules.Notifications.Domain;

/// <summary>
/// Le serveur écrit à une adresse fournie par le navigateur : seuls les services de notifications de Google, Mozilla, Apple et Microsoft
/// sont acceptés, sinon un joueur ferait appeler par le serveur l'adresse de son choix (SSRF).
/// </summary>
public static class PushEndpoint
{
    private static readonly string[] Hosts = ["fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com"];
    private static readonly string[] HostSuffixes = [".push.services.mozilla.com", ".push.apple.com", ".notify.windows.com"];

    public static bool IsAllowed(string? endpoint) =>
        endpoint is { Length: > 0 and <= PushSubscription.EndpointMaxLength }
        && Uri.TryCreate(endpoint, UriKind.Absolute, out var uri)
        && uri.Scheme == Uri.UriSchemeHttps
        && uri.IsDefaultPort
        && uri.UserInfo.Length == 0
        && (Hosts.Contains(uri.Host, StringComparer.OrdinalIgnoreCase) || HostSuffixes.Any(suffix => uri.Host.EndsWith(suffix, StringComparison.OrdinalIgnoreCase)));
}
