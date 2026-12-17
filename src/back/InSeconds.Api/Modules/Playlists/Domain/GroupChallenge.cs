namespace InSeconds.Api.Modules.Playlists.Domain;

/// <summary>
/// Un défi sur playlist proposé à un groupe d'amis : le lien entre un défi (<see cref="Challenge"/>) et un groupe (Social, par son identifiant seul : aucun
/// joueur ici). Un groupe n'a qu'un défi actif à la fois. La fin est une date, écrite une fois à l'ouverture (minuit UTC à la fin du jour d'ouverture plus
/// <c>Playlists:GroupChallengeDays</c> jours) : l'état « actif » se calcule à chaque lecture (<see cref="IsActive"/>), la tâche de nuit ne fait que poser la marque de fin. <see cref="EndedAt"/>
/// garde seulement la marque posée par le créateur (« clore ») ou par la tâche de nuit et par l'ouverture d'un nouveau défi (fin de la date, <see cref="ExpiresAt"/>).
/// Supprimé avec son défi (purge) ou avec son groupe.
/// </summary>
public sealed class GroupChallenge
{
    /// <summary>
    /// Combien de jours un défi de groupe terminé ou clos reste dans la liste des joueurs du groupe : l'historique va jusqu'à la purge des défis (90 jours après la dernière
    /// partie, <c>Playlists:PurgeAfterDays</c>), au plus <see cref="MaxEndedFollowed"/> défis terminés.
    /// </summary>
    public const int FollowedEndedDays = 90;

    /// <summary>Combien de défis de groupe terminés ou clos la liste d'un joueur rend au plus (du plus récent au plus ancien).</summary>
    public const int MaxEndedFollowed = 50;

    private GroupChallenge()
    {
    }

    /// <summary>Attribué dès l'ajout (séquence HiLo).</summary>
    public int Id { get; private set; }

    public int ChallengeId { get; private set; }

    /// <summary>Le groupe (identifiant de Social, clé étrangère déclarée par le nom du type).</summary>
    public int GroupId { get; private set; }

    public DateTimeOffset CreatedAt { get; private set; }

    /// <summary>La fin du défi de groupe : au-delà, il n'est plus actif.</summary>
    public DateTimeOffset ExpiresAt { get; private set; }

    /// <summary>Quand il a été clos à la main (par le créateur), ou marqué clos après sa date de fin ; vide tant qu'aucun des deux ne s'est produit.</summary>
    public DateTimeOffset? EndedAt { get; private set; }

    public static GroupChallenge Create(int challengeId, int groupId, DateTimeOffset now, DateTimeOffset expiresAt) =>
        new() { ChallengeId = challengeId, GroupId = groupId, CreatedAt = now, ExpiresAt = expiresAt };

    /// <summary>Actif : ni clos, ni arrivé à sa date de fin. Les parties tardives restent jouables sur le lien, hors du classement du groupe.</summary>
    public bool IsActive(DateTimeOffset now) => EndedAt is null && now < ExpiresAt;

    /// <summary>
    /// Ouvert : actif **et** quelqu'un du groupe n'a pas encore fini sa partie. Dès que tout le groupe a joué, le défi est terminé (le groupe peut en recevoir un autre tout de
    /// suite) ; la date de fin et la clôture du créateur restent le filet d'un membre qui ne joue pas. <paramref name="memberCount"/> est le nombre de membres du groupe
    /// aujourd'hui : un membre arrivé après la fin de tous rouvre le défi tant qu'il n'a pas joué.
    /// </summary>
    public bool IsOpen(DateTimeOffset now, int playedCount, int memberCount) => IsActive(now) && playedCount < memberCount;

    /// <summary>Quand il s'est terminé : le geste du créateur, sinon sa date de fin une fois arrivée (avant le passage de la tâche de nuit) ; vide tant qu'il est actif.</summary>
    public DateTimeOffset? EndedOrExpiredAt(DateTimeOffset now) => EndedAt ?? (now >= ExpiresAt ? ExpiresAt : null);

    /// <summary>Le créateur le clôt : l'instant de son geste, jamais après la date de fin.</summary>
    public void End(DateTimeOffset now) => EndedAt ??= now < ExpiresAt ? now : ExpiresAt;
}

/// <summary>Le port d'écriture et de lecture des défis de groupe (Domain, comme <see cref="IChallengeStore"/>).</summary>
public interface IGroupChallengeStore
{
    void Add(GroupChallenge groupChallenge);

    /// <summary>
    /// Verrou de la transaction en cours, propre à ce groupe : deux ouvertures simultanées (double clic) ne créent pas deux défis actifs. Exige une
    /// transaction (celle de Wolverine).
    /// </summary>
    Task LockGroupAsync(int groupId, CancellationToken ct);

    /// <summary>Marque comme clos (à leur date de fin) les défis de groupe périmés, pour un groupe ou pour tous ; rend leur nombre. Écrit tout de suite.</summary>
    Task<int> CloseExpiredAsync(DateTimeOffset now, int? groupId, CancellationToken ct);

    /// <summary>Le défi de groupe encore ouvert (ni clos ni périmé) de ce groupe, suivi pour être modifié, ou <c>null</c>.</summary>
    Task<GroupChallenge?> FindActiveOfGroupAsync(int groupId, DateTimeOffset now, CancellationToken ct);

    /// <summary>Les défis de groupe encore ouverts de ce défi parmi ces groupes, le plus récent d'abord (lecture seule).</summary>
    Task<IReadOnlyList<GroupChallenge>> ListActiveAsync(int challengeId, IReadOnlyCollection<int> groupIds, DateTimeOffset now, CancellationToken ct);

    /// <summary>Pour chacun de ces groupes qui en a un, le défi de groupe encore ouvert : son défi (lecture seule). Un groupe n'en a qu'un à la fois.</summary>
    Task<IReadOnlyDictionary<int, int>> ActiveChallengeByGroupAsync(IReadOnlyCollection<int> groupIds, DateTimeOffset now, CancellationToken ct);

    /// <summary>
    /// Les défis de groupe de ces groupes à suivre : les encore ouverts et ceux terminés ou clos (à <c>EndedAt</c>, sinon à leur date de fin) depuis <paramref name="endedSince"/>,
    /// le plus récent d'abord (lecture seule).
    /// </summary>
    Task<IReadOnlyList<GroupChallenge>> ListFollowedOfGroupsAsync(IReadOnlyCollection<int> groupIds, DateTimeOffset now, DateTimeOffset endedSince, CancellationToken ct);

    /// <summary>Le défi de groupe de ce défi pour ce groupe (actif ou terminé), suivi, ou <c>null</c>.</summary>
    Task<GroupChallenge?> FindAsync(int challengeId, int groupId, CancellationToken ct);
}
