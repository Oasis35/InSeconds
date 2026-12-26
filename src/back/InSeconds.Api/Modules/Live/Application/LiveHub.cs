using InSeconds.Api.Modules.Players.Contracts;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;

namespace InSeconds.Api.Modules.Live.Application;

/// <summary>
/// Le direct du live : une connexion par téléphone, sur laquelle le serveur envoie à chaque joueur son propre état dès qu'il change. **Il ne reçoit rien** :
/// monter, écouter, répondre et descendre restent des routes, et la relecture de l'état reste le signe de présence (un joueur dont le compte est effacé
/// ou l'appareil déconnecté ne la passe plus, et ne reçoit plus rien).
/// </summary>
[Authorize]
public sealed class LiveHub(LiveRules rules, IPlayerPermissions permissions) : Hub
{
    public const string Path = "/api/live/hub";

    /// <summary>Le message qui porte un <see cref="LiveStateResponse"/>.</summary>
    public const string StateMessage = "state";

    public override async Task OnConnectedAsync()
    {
        // La même porte que les routes : mode et direct ouverts, droit testeur.
        if (!rules.PushEnabled
            || !Guid.TryParse(Context.UserIdentifier, out var playerId)
            || !await permissions.HasAsync(playerId, PlayerPermissionKeys.Tester, Context.ConnectionAborted))
        {
            Context.Abort();
            return;
        }

        await base.OnConnectedAsync();
    }
}
