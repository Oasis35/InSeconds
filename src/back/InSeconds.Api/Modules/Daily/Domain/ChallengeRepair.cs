namespace InSeconds.Api.Modules.Daily.Domain;

/// <summary>
/// Ce que les parties ont déjà pris d'un défi : de quoi décider si l'admin peut en changer un morceau ou le refaire.
/// </summary>
/// <param name="StartedSessions">Toutes les parties du défi, quel que soit leur statut.</param>
/// <param name="PendingSessions">Celles qui sont encore en cours : leur navigateur garde les extraits de tout le défi (reçus au démarrage).</param>
/// <param name="TouchedPositions">Les positions qui ont une réponse ou un verrou (morceau écouté) dans au moins une partie, tout statut.</param>
public sealed record ChallengeUsage(int StartedSessions, int PendingSessions, IReadOnlySet<int> TouchedPositions);

/// <summary>Pourquoi l'admin ne peut pas réparer le défi du jour.</summary>
public enum RepairRefusal
{
    /// <summary>Rien ne s'y oppose.</summary>
    None,

    /// <summary>Des joueurs ont déjà une réponse ou un verrou sur ce morceau.</summary>
    TrackAlreadyPlayed,

    /// <summary>Des parties sont en cours : leur navigateur détient les extraits du défi, un morceau changé sous elles ne serait pas celui qu'elles écoutent.</summary>
    SessionsInProgress,

    /// <summary>Des parties ont commencé : le défi entier ne se refait plus.</summary>
    SessionsStarted,
}

/// <summary>
/// La règle d'éligibilité des réparations de l'admin sur le défi du jour. Pure : la même règle sert à l'écran (états grisés) et aux routes.
/// Le défi est le même pour tout le monde (piège 31 et 35) : on ne le touche que là où aucun joueur n'a rien vu.
/// </summary>
public static class ChallengeRepairPolicy
{
    /// <summary>Changer le morceau de cette position : aucune réponse ni verrou dessus, et aucune partie en cours.</summary>
    public static RepairRefusal CanReplace(int position, ChallengeUsage usage)
    {
        if (usage.TouchedPositions.Contains(position))
            return RepairRefusal.TrackAlreadyPlayed;
        return usage.PendingSessions > 0 ? RepairRefusal.SessionsInProgress : RepairRefusal.None;
    }

    /// <summary>Refaire tout le défi : aucune partie n'a commencé.</summary>
    public static RepairRefusal CanRegenerate(ChallengeUsage usage) =>
        usage.StartedSessions > 0 ? RepairRefusal.SessionsStarted : RepairRefusal.None;
}
