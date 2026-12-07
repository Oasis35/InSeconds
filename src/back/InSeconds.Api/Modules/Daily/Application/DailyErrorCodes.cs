namespace InSeconds.Api.Modules.Daily.Application;

/// <summary>Codes d'erreur du défi du jour, côté joueur (préfixe <c>daily.</c>) ; ceux de l'admin sont dans <see cref="DailyAdminErrorCodes"/>. Ne jamais renommer un code publié.</summary>
public static class DailyErrorCodes
{
    /// <summary>Pas de défi aujourd'hui et le pool ne permet pas d'en générer un.</summary>
    public const string NoChallenge = "daily.no_challenge";

    public const string AlreadyPlayed = "daily.already_played";

    /// <summary>Le joueur a abandonné (bouton) ou laissé expirer la partie du jour : il ne la rejoue pas.</summary>
    public const string Abandoned = "daily.abandoned";

    public const string SessionNotFound = "daily.session_not_found";

    public const string TrackNotFound = "daily.track_not_found";

    /// <summary>Piège 35 : le morceau en cours n'a pas reçu sa réponse, le verrou ne se déplace pas.</summary>
    public const string TrackLockNotReleased = "daily.track_lock_not_released";

    public const string AlreadyAnswered = "daily.already_answered";

    /// <summary>
    /// Les réponses de ce jour ne sont pas publiées : date mal écrite, pas de défi ce jour-là, ou le défi du jour même (on ne publie qu'à partir du
    /// lendemain).
    /// </summary>
    public const string ArchiveNotAvailable = "daily.archive_not_available";

    /// <summary>Le mois de l'historique n'est pas écrit `aaaa-mm`.</summary>
    public const string InvalidMonth = "daily.invalid_month";

    /// <summary>« À réécouter » : le filtre n'est pas `all`, `none` ou `half`, ou le jour de départ n'est pas écrit `aaaa-mm-jj`.</summary>
    public const string InvalidReplayQuery = "daily.invalid_replay_query";

    /// <summary>Le profil d'oreille : la période n'est pas `8w`, `6m` ou `all`.</summary>
    public const string InvalidPeriod = "daily.invalid_period";

    /// <summary>Le palier annoncé est inférieur à la durée que le serveur a vu écouter sur ce morceau (anti-triche).</summary>
    public const string ListenedBelowMinimum = "daily.listened_duration_below_verified_minimum";

    /// <summary>Pas d'indice avant le premier seuil d'écoute (<c>Daily:HintUnlockDurationsSeconds</c>).</summary>
    public const string HintLocked = "daily.hint_locked";

    /// <summary>Tous les indices du défi sont pris (<c>Daily:HintsPerChallenge</c>).</summary>
    public const string HintLimitReached = "daily.hint_limit_reached";

    // Réparation du défi du jour par l'admin (Admin/RepairTodayChallenge.cs).

    /// <summary>Pas de défi aujourd'hui : rien à remplacer ni à refaire.</summary>
    public const string ChallengeMissing = "daily.challenge_missing";

    /// <summary>Le défi du jour existe déjà : rien à générer.</summary>
    public const string ChallengeExists = "daily.challenge_exists";

    /// <summary>Pas assez de morceaux jouables hors cooldown pour ce tirage.</summary>
    public const string PoolInsufficient = "daily.pool_insufficient";

    /// <summary>Des joueurs ont déjà une réponse ou un verrou sur ce morceau : il ne se remplace plus.</summary>
    public const string RepairTrackPlayed = "daily.repair_track_played";

    /// <summary>Des parties sont en cours : leur navigateur garde les extraits du défi, aucun morceau ne change sous elles.</summary>
    public const string RepairSessionsInProgress = "daily.repair_sessions_in_progress";

    /// <summary>Des parties ont commencé : le défi entier ne se refait plus.</summary>
    public const string RepairSessionsStarted = "daily.repair_sessions_started";

    // Morceaux imposés au défi de demain (Admin/ForcedTracks.cs).

    /// <summary>Plus de morceaux imposés qu'un défi n'en compte.</summary>
    public const string ForcedTracksTooMany = "daily.forced_tracks_too_many";

    /// <summary>Un morceau imposé n'est pas tirable demain (en cooldown, désactivé, sans extrait ou inconnu).</summary>
    public const string ForcedTrackUnavailable = "daily.forced_track_unavailable";

    /// <summary>Le défi de demain est déjà tiré : il ne reçoit plus de morceau imposé.</summary>
    public const string ForcedTracksClosed = "daily.forced_tracks_closed";
}

/// <summary>
/// Codes d'erreur des routes et tâches **admin** du défi du jour (préfixe <c>admin.</c>). Ne jamais renommer un code publié.
/// </summary>
public static class DailyAdminErrorCodes
{
    /// <summary>Pas assez de morceaux jouables hors cooldown : renvoyé par la tâche, lu par <c>GET /api/admin/jobs/last-runs</c>.</summary>
    public const string PoolInsufficient = "admin.pool_insufficient";

    /// <summary>Une date qui n'est pas au format aaaa-mm-jj.</summary>
    public const string InvalidDate = "admin.invalid_date";

    /// <summary>Un mois qui n'est pas au format aaaa-mm.</summary>
    public const string InvalidMonth = "admin.invalid_month";

    /// <summary>Une période de statistiques qui n'est ni de 7, ni de 30, ni de 90 jours.</summary>
    public const string InvalidPeriod = "admin.invalid_period";

    /// <summary>La photo figée n'a de sens que pour un jour terminé pour de bon (J-2 et avant) : la veille peut encore recevoir une fin de partie (piège 18).</summary>
    public const string DayNotOver = "admin.day_not_over";

    /// <summary>La tâche qui fige les statistiques a échoué sur au moins un jour (les autres ont été figés) : voir le journal.</summary>
    public const string CloseDayFailed = "admin.close_day_failed";

    /// <summary>Un recalcul de toutes les photos figées est déjà en cours : on ne le double pas.</summary>
    public const string RecomputeInProgress = "admin.recompute_in_progress";

    /// <summary>La clé n'est pas un réglage que l'admin a le droit de modifier (<c>PUT /api/admin/daily/game-settings/{key}</c>).</summary>
    public const string SettingUnknown = "admin.setting_unknown";

    /// <summary>La valeur est hors des bornes du réglage ou incohérente : rien n'est écrit (le démarrage la refuserait).</summary>
    public const string SettingInvalid = "admin.setting_invalid";
}
