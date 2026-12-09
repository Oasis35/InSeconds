namespace InSeconds.Api.Modules.Gameplay.Contracts;

/// <summary>
/// Les règles d'une manche que les modes **partagent** : paliers d'écoute, barème, seconde tentative, indices. Les valeurs viennent des réglages
/// du jeu (lus à chaud, à chaque appel) : un mode qui veut « les mêmes règles que le défi du jour » les lit ici, sans connaître le Daily, qui
/// implémente ce contrat. La mécanique pure est dans <see cref="RoundRuleChecks"/>.
/// </summary>
public interface IRoundRules
{
    /// <summary>Les paliers d'écoute que le joueur peut annoncer.</summary>
    IReadOnlyList<decimal> AllowedDurations { get; }

    /// <summary>Les points de chaque palier.</summary>
    IReadOnlyList<DurationScore> DurationScores { get; }

    /// <summary>Le barème, seconde tentative comprise.</summary>
    IScoringPolicy Scoring { get; }

    /// <summary>Le score de la seconde tentative en pourcentage de la première (0 : pas de seconde tentative).</summary>
    int RetryScorePercent { get; }

    /// <summary>Le stock d'indices d'un défi (0 : aucun).</summary>
    int HintsPerChallenge { get; }

    /// <summary>Les durées d'écoute (vues par le serveur) qui ouvrent le niveau 1, 2, 3 puis 4 d'un indice.</summary>
    IReadOnlyList<decimal> HintUnlockSeconds { get; }
}

/// <summary>Les règles d'une manche, en fonctions pures : le même verdict dans tous les modes qui les appliquent.</summary>
public static class RoundRuleChecks
{
    /// <summary>Un palier d'écoute que le joueur peut annoncer (0, le morceau sans extrait, se vérifie à part).</summary>
    public static bool IsAllowedDuration(IRoundRules rules, decimal seconds)
    {
        ArgumentNullException.ThrowIfNull(rules);
        return rules.AllowedDurations.Contains(seconds);
    }

    /// <summary>
    /// Le niveau d'indice que cette écoute ouvre : le plus haut dont le seuil est atteint, 0 si aucun. <paramref name="listenedSeconds"/> est ce que le
    /// serveur a vu, jamais ce que le client annonce (piège 35).
    /// </summary>
    public static int HintLevelAt(IReadOnlyList<decimal> unlockSeconds, decimal listenedSeconds)
    {
        ArgumentNullException.ThrowIfNull(unlockSeconds);
        var level = 0;
        for (var i = 0; i < unlockSeconds.Count; i++)
        {
            if (listenedSeconds >= unlockSeconds[i])
                level = i + 1;
        }

        return level;
    }

    /// <summary>
    /// La seconde tentative est-elle offerte ? Seulement si le réglage est actif, si le morceau n'a pas encore de tentative ratée, pour un morceau avec
    /// extrait (palier 0 : rien à retenter), pour une réponse qui n'est ni « passer » ni vide, et si l'artiste et le titre ne sont pas tous deux trouvés.
    /// </summary>
    public static bool CanOfferRetry(bool retryEnabled, int failedAttemptsOnTrack, decimal claimedSeconds, bool blankAnswer, bool foundBoth) =>
        retryEnabled && failedAttemptsOnTrack == 0 && claimedSeconds > 0 && !blankAnswer && !foundBoth;

    /// <summary>
    /// Un indice peut-il être pris sur le morceau en cours ? Toujours si le joueur en a déjà pris un dessus (il lui est rendu tel quel), sinon tant que le
    /// stock du défi n'est pas épuisé.
    /// </summary>
    public static bool CanTakeHint(int hintLevelOfCurrentTrack, int hintsUsed, int hintsPerChallenge) =>
        hintLevelOfCurrentTrack > 0 || hintsUsed < hintsPerChallenge;
}
