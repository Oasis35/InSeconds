namespace InSeconds.Api.Modules.Players.Contracts;

/// <summary>
/// Ce qu'un mode de jeu fait quand un compte est créé (un invité converti, ou un nouveau joueur) : par exemple le gel de série offert par Daily.
/// Chaque mode **ajoute** son implémentation au conteneur (<c>services.AddScoped&lt;IAccountCreationHook, …&gt;()</c>), Players les appelle toutes,
/// **dans la transaction de la création** (pas par l'outbox : le joueur doit voir son effet tout de suite, sinon toasts manquants ou doubles).
/// Players ne connaît donc aucun mode : le sens est celui des autres contrats, le mode dépend de Players, jamais l'inverse.
/// </summary>
public interface IAccountCreationHook
{
    /// <summary>
    /// Le compte de <paramref name="playerId"/> vient d'être créé. Rien n'est enregistré par l'appelant avant la fin : l'implémentation ne
    /// sauvegarde pas, elle ajoute à la transaction ouverte.
    /// </summary>
    Task OnAccountCreatedAsync(Guid playerId, CancellationToken ct);
}
