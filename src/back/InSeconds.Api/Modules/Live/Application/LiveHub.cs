using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;

namespace InSeconds.Api.Modules.Live.Application;

/// <summary>
/// Le direct du live : une connexion par téléphone, sur laquelle le serveur envoie à chaque joueur son propre état dès qu'il change. **Il ne reçoit rien** :
/// monter, écouter, répondre et descendre restent des routes, et la relecture de l'état reste le signe de présence. L'accès n'étant vérifié qu'à la
/// connexion, le serveur la coupe après <see cref="MaxConnectionAge"/> : le téléphone se reconnecte, et un appareil déconnecté ou un droit retiré n'y revient pas.
/// </summary>
[Authorize]
public sealed class LiveHub(LiveRules rules, LiveGate gate, TimeProvider time) : Hub
{
    public const string Path = "/api/live/hub";

    public static readonly TimeSpan MaxConnectionAge = TimeSpan.FromMinutes(5);

    /// <summary>Le message qui porte un <see cref="LiveStateResponse"/>.</summary>
    public const string StateMessage = "state";

    public override async Task OnConnectedAsync()
    {
        // La même porte que les routes : mode et direct ouverts, droit testeur.
        if (!rules.PushEnabled
            || !Guid.TryParse(Context.UserIdentifier, out var playerId)
            || await gate.CheckAsync(playerId, Context.ConnectionAborted) != LiveAccess.Open)
        {
            Context.Abort();
            return;
        }

        _ = CloseWhenTooOldAsync(Context);
        await base.OnConnectedAsync();
    }

    private async Task CloseWhenTooOldAsync(HubCallerContext connection)
    {
        try
        {
            await Task.Delay(MaxConnectionAge, time, connection.ConnectionAborted);
            connection.Abort();
        }
        catch (OperationCanceledException)
        {
            // Partie avant : rien à couper.
        }
    }
}
