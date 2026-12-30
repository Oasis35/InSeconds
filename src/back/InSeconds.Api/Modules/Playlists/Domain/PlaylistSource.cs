using InSeconds.Api.Modules.Catalogue.Contracts;

namespace InSeconds.Api.Modules.Playlists.Domain;

/// <summary>
/// Ce que l'on sait d'une playlist Deezer déjà mise en défi : combien de morceaux Deezer annonce, quand on l'a vérifié pour la dernière fois, et si elle a
/// disparu (supprimée ou rendue privée). Une ligne par playlist Deezer, partagée par tous les créateurs qui l'ont utilisée : c'est une donnée publique de
/// Deezer, sans lien avec un joueur (aucun <c>player_id</c>), donc hors de l'effacement d'un joueur. Elle sert à la liste « Tes playlists » (nombre de titres,
/// avertissement « playlist très longue ») ; elle n'est jamais la source de vérité du jeu : un tirage relit la playlist (<see cref="ChallengeCreationFlow"/>).
/// Les playlists Spotify converties et celles faites à la main n'en ont pas.
/// </summary>
public sealed class PlaylistSource
{
    private PlaylistSource()
    {
    }

    /// <summary>L'identifiant de la playlist chez Deezer.</summary>
    public long PlaylistId { get; private set; }

    /// <summary>Le nombre de morceaux que Deezer annonce ; <c>null</c> tant qu'on ne l'a pas lu.</summary>
    public int? AnnouncedTracks { get; private set; }

    /// <summary>La dernière vérification chez Deezer (ou le dernier tirage, qui lit aussi la taille) ; <see cref="DateTimeOffset.UnixEpoch"/> tant qu'elle n'a jamais eu lieu.</summary>
    public DateTimeOffset CheckedAt { get; private set; }

    /// <summary>L'empreinte que Deezer donne de la playlist à la dernière vérification : elle change quand la playlist est modifiée, même à taille égale ; <c>null</c> tant qu'on ne l'a pas lue.</summary>
    public string? Checksum { get; private set; }

    /// <summary>Deezer a dit que la playlist n'existe plus (ou n'est plus publique). Une vérification qui la retrouve efface la marque.</summary>
    public bool Gone { get; private set; }

    /// <summary>Combien de vérifications de suite n'ont rien changé (de 0 à <see cref="RefreshCadence.MaxStreak"/>) : plus il est haut, plus la vérification suivante est lointaine.</summary>
    public int UnchangedStreak { get; private set; }

    /// <summary>La date avant laquelle la playlist n'est pas revérifiée ; <c>null</c> : à vérifier dès qu'on la regarde (ligne neuve ou d'avant la cadence adaptative).</summary>
    public DateTimeOffset? NextCheckAt { get; private set; }

    /// <summary>Combien de morceaux jouables (avec extrait) la dernière lecture a trouvés ; <c>null</c> tant qu'on ne l'a pas lue.</summary>
    public int? PlayableTracks { get; private set; }

    /// <summary>Combien de morceaux muets (annoncés sans extrait) la dernière lecture a trouvés ; <c>null</c> tant qu'on ne l'a pas lue.</summary>
    public int? SilentTracks { get; private set; }

    /// <summary>
    /// Une vérification est en file pour cette playlist depuis cet instant : une autre ouverture de la liste ne la met pas une seconde fois en file avant
    /// <see cref="PlaylistsRules.RefreshAfter"/>.
    /// </summary>
    public DateTimeOffset? RefreshClaimedAt { get; private set; }

    /// <summary>
    /// Le nom de la playlist, gardé au moment où son dernier créateur l'a supprimée (l'écran « Supprimées » de l'admin le montre) ; <c>null</c> sur une playlist qui sert encore. Un titre de playlist
    /// publique, sans lien avec un joueur.
    /// </summary>
    public string? Title { get; private set; }

    /// <summary>
    /// Le service de la playlist, gardé au même moment que <see cref="Title"/> : tant qu'elle sert, ses défis le disent (leur lien d'origine) ; ensuite, plus rien d'autre que cette
    /// ligne. <c>null</c> sur une playlist qui sert encore.
    /// </summary>
    public PlaylistService? Service { get; private set; }

    /// <summary>
    /// Quand le dernier créateur a supprimé cette playlist : plus aucun défi ne s'en sert, la ligne est gardée pour l'admin (taille, muets, journal des vérifications) jusqu'à sa suppression
    /// définitive ou <see cref="PlaylistsRules.DeletedRetentionDays"/> jours. Une nouvelle création sur cette playlist efface la marque. <c>null</c> : la playlist sert, ou n'a jamais été supprimée.
    /// </summary>
    public DateTimeOffset? DeletedAt { get; private set; }
}

/// <summary>Une playlist supprimée par son dernier créateur, telle que l'admin la liste : ce que l'on en savait, sans aucun joueur ni code de lien.</summary>
public sealed record DeletedPlaylistInfo(
    long PlaylistId, string? Title, string Kind, DateTimeOffset DeletedAt, int? AnnouncedTracks, int? PlayableTracks, int? SilentTracks);

/// <summary>Ce que la liste montre d'une playlist Deezer.</summary>
public sealed record PlaylistSourceInfo(
    long PlaylistId, int? AnnouncedTracks, DateTimeOffset CheckedAt, bool Gone, string? Checksum = null, int? PlayableTracks = null, int? SilentTracks = null, int UnchangedStreak = 0,
    DateTimeOffset? NextCheckAt = null);

/// <summary>
/// L'accès aux sources de playlists. Chaque écriture est une instruction SQL qui part tout de suite (<c>INSERT … ON CONFLICT</c>, <c>UPDATE</c>) : deux
/// créateurs qui utilisent la même playlist en même temps ne se heurtent jamais sur la clé, et la vérification en arrière-plan n'a pas besoin de transaction.
/// </summary>
public interface IPlaylistSourceStore
{
    /// <summary>Ce que l'on sait de ces playlists Deezer (celles sans ligne n'y sont pas).</summary>
    Task<IReadOnlyDictionary<long, PlaylistSourceInfo>> FindAsync(IReadOnlyCollection<long> playlistIds, CancellationToken ct);

    /// <summary>
    /// La playlist vient d'être lue pour un défi (création, nouveau tirage) : sans ligne, on en crée une avec sa taille, son empreinte et la date (aucun mode ne l'avait lue,
    /// la lecture vient donc de Deezer). Une ligne qui existe ne bouge pas, hors les valeurs encore vides : la lecture a pu venir du cache, donc d'une version
    /// périmée ; seule la vérification (<see cref="RecordCheckAsync"/>) dit l'état chez Deezer.
    /// </summary>
    Task RecordReadAsync(long playlistId, int announcedTracks, string? checksum, int? playableTracks, int? silentTracks, DateTimeOffset now, DateTimeOffset nextCheckAt, CancellationToken ct);

    /// <summary>La liste vient d'être relue chez Deezer (relecture en file) : le nombre de jouables et de muets qu'elle a rendus, écrit sans condition.</summary>
    Task RecordCountsAsync(long playlistId, int playableTracks, int silentTracks, CancellationToken ct);

    /// <summary>La vérification a répondu : la taille et l'empreinte (<c>null</c> pour la taille : Deezer dit qu'elle a disparu, les dernières valeurs sont gardées) et la date ; la file est libérée.</summary>
    Task RecordCheckAsync(long playlistId, int? announcedTracks, string? checksum, DateTimeOffset now, int unchangedStreak, DateTimeOffset nextCheckAt, CancellationToken ct);

    /// <summary>La source n'a pas répondu : rien ne change (piège 16), la file est libérée et la vérification repart à <paramref name="retryAt"/>, sans bloquer les autres playlists.</summary>
    Task RecordUnavailableAsync(long playlistId, DateTimeOffset retryAt, CancellationToken ct);

    /// <summary>
    /// Parmi ces playlists, celles dont la prochaine vérification est due (<c>next_check_at</c> passé ou vide : fraîcheur adaptative, <see cref="RefreshCadence"/>) et qu'aucune réservation postérieure à <paramref name="staleBefore"/> n'a déjà mises en
    /// file : au plus <paramref name="max"/>, les plus anciennes d'abord, **réservées d'un coup** (<paramref name="now"/> en file). Une playlist sans ligne en
    /// reçoit une (jamais vérifiée). Deux ouvertures simultanées ne se partagent jamais la même playlist.
    /// </summary>
    Task<IReadOnlyList<long>> ClaimStaleAsync(IReadOnlyCollection<long> playlistIds, DateTimeOffset staleBefore, DateTimeOffset now, int max, CancellationToken ct);

    /// <summary>
    /// Réserve la vérification d'une playlist à la demande de l'admin, sans attendre sa prochaine échéance : refusée (<c>false</c>) si elle a été vérifiée ou réservée après
    /// <paramref name="notAfter"/> (la pause entre deux relances).
    /// </summary>
    Task<bool> ForceClaimAsync(long playlistId, DateTimeOffset now, DateTimeOffset notAfter, CancellationToken ct);

    /// <summary>
    /// Supprime les lignes dont plus aucun défi ne se sert (la purge des défis les laisse sans objet), **sauf** celles qu'un créateur a supprimées (<see cref="PlaylistSource.DeletedAt"/>) : l'admin les garde jusqu'à
    /// <see cref="PurgeDeletedBeforeAsync"/> ou à sa propre suppression. Rend le nombre de lignes supprimées.
    /// </summary>
    Task<int> DeleteOrphansAsync(CancellationToken ct);

    /// <summary>
    /// Un créateur vient de supprimer ses défis sur cette playlist : si plus aucun défi (d'aucun créateur) ne s'en sert, la ligne est marquée supprimée à <paramref name="now"/> et garde le nom
    /// (<paramref name="title"/>) pour l'admin ; sinon, ou sans ligne (playlist faite à la main), rien ne change. Écriture immédiate.
    /// </summary>
    Task MarkDeletedAsync(long playlistId, string title, PlaylistService service, DateTimeOffset now, CancellationToken ct);

    /// <summary>Les playlists supprimées par leur dernier créateur, la plus récemment supprimée d'abord (aucune ne sert plus à un défi).</summary>
    Task<IReadOnlyList<DeletedPlaylistInfo>> ListDeletedAsync(CancellationToken ct);

    /// <summary>
    /// Efface pour de bon une playlist supprimée : sa ligne et son journal des vérifications. Refusé (<c>false</c>) si elle n'est pas marquée supprimée ou si un défi s'en sert de nouveau (la création
    /// qui la reprend efface la marque, mais un défi n'est jamais emporté ici).
    /// </summary>
    Task<bool> DeleteDeletedAsync(long playlistId, CancellationToken ct);

    /// <summary>Efface les playlists supprimées avant <paramref name="before"/> (ligne et journal), sans défi. Rend leur nombre.</summary>
    Task<int> PurgeDeletedBeforeAsync(DateTimeOffset before, CancellationToken ct);
}
