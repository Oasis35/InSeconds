using System.Security.Cryptography;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Gameplay.Contracts;

namespace InSeconds.Api.Modules.Playlists.Domain;

/// <summary>
/// Un défi sur playlist : les morceaux d'une playlist Deezer publique collée par un compte, tirés une fois et figés. Un lien (le <see cref="Code"/>) donne
/// accès à ces morceaux, à qui l'a, invité compris. Le défi ne compte pour rien : ni série, ni classement, ni points de groupe. Le joueur qui le crée est
/// gardé (<see cref="CreatorId"/>) pour ses droits RGPD (effacement, copie des données) et pour limiter le nombre de ses défis. Un défi sans partie depuis
/// longtemps est purgé (<c>Playlists:PurgeAfterDays</c>).
/// </summary>
public sealed class Challenge
{
    /// <summary>La borne de la colonne de l'identifiant de la playlist Spotify (22 caractères aujourd'hui).</summary>
    public const int OriginReferenceLength = 300;

    /// <summary>La borne de la colonne du titre de la playlist.</summary>
    public const int PlaylistTitleLength = 100;

    /// <summary>La borne de la colonne de l'adresse de l'image de la playlist.</summary>
    public const int PlaylistCoverUrlLength = 300;

    /// <summary>Le titre montré à la place d'un titre de playlist qui prête à confusion (nom réservé).</summary>
    public const string GenericTitle = "Playlist Deezer";

    /// <summary>Le titre d'une playlist faite à la main que son créateur n'a pas nommée.</summary>
    public const string HandMadeTitle = "Ma playlist";

    private readonly List<ChallengeTrack> _tracks = [];

    private Challenge()
    {
    }

    /// <summary>Attribué dès l'ajout (séquence HiLo).</summary>
    public int Id { get; private set; }

    /// <summary>Le lien du défi (<see cref="ChallengeCode"/>), unique.</summary>
    public string Code { get; private set; } = "";

    public Guid CreatorId { get; private set; }

    /// <summary>L'identifiant de la playlist chez Deezer ; pour une playlist convertie, l'identifiant stable (négatif) que sa source en dérive de <see cref="OriginReference"/> ; pour une playlist faite à la main, un identifiant négatif tiré au hasard.</summary>
    public long PlaylistId { get; private set; }

    /// <summary>Le lien canonique d'où la playlist convertie (Spotify) a été lue, que sa source sait relire ; <c>null</c> pour une playlist Deezer ou faite à la main. Opaque pour ce module.</summary>
    public string? OriginReference { get; private set; }

    /// <summary>
    /// Le défi est bâti sur une playlist composée à la main (morceaux cherchés un à un chez Deezer) : <see cref="PlaylistId"/> est alors un identifiant négatif
    /// tiré au hasard, et ses morceaux sont les ajouts du créateur sur cette playlist (<c>playlist_pool_additions</c>), d'où « Tirer 5 autres » les tire.
    /// </summary>
    public bool HandMade { get; private set; }

    /// <summary>
    /// Ce qu'un nouveau tirage relit : le lien de la playlist Spotify d'où le défi a été bâti, sinon l'identifiant de la playlist Deezer. Le texte que le joueur avait collé n'est
    /// jamais gardé (piège 36).
    /// </summary>
    public string SourceInput => OriginReference ?? PlaylistId.ToString(System.Globalization.CultureInfo.InvariantCulture);

    /// <summary>Le titre de la playlist tel que Deezer le donne, tronqué : un texte libre de tiers, à ne pas journaliser.</summary>
    public string PlaylistTitle { get; private set; } = "";

    /// <summary>
    /// L'adresse de l'image de la playlist chez Deezer (<c>*.dzcdn.net</c>), Spotify (<c>i.scdn.co</c> ou <c>*.spotifycdn.com</c>) ou Apple Music (<c>*.mzstatic.com</c>), jamais l'image (piège 47) ; <c>null</c> sans image. Montrée en
    /// petit à qui a le lien et dans l'aperçu du lien collé dans une messagerie : c'est une exception assumée au piège 31 (l'image d'une playlist peut être une mosaïque de pochettes de ses morceaux).
    /// </summary>
    public string? PlaylistCoverUrl { get; private set; }

    /// <summary>La graine du tirage : les mêmes morceaux jouables et la même graine donnent les mêmes morceaux.</summary>
    public int Seed { get; private set; }

    public DateTimeOffset CreatedAt { get; private set; }

    /// <summary>
    /// Combien de morceaux jouables la playlist avait à ce tirage (le « sur 87 » du compteur « vus ») ; <c>null</c> pour un défi tiré avant que ce chiffre soit
    /// gardé. Un nombre, jamais un morceau (piège 31).
    /// </summary>
    public int? PlayableTracks { get; private set; }

    /// <summary>
    /// Combien de morceaux Deezer annonçait pour la playlist à ce tirage ; <c>null</c> pour une playlist Spotify, une playlist faite à la main ou un défi tiré
    /// avant que ce chiffre soit gardé. Comparé à la taille annoncée plus tard, il dit combien de nouveaux titres sont arrivés depuis.
    /// </summary>
    public int? AnnouncedTracks { get; private set; }

    /// <summary>La dernière fois que quelqu'un a joué ce défi ; vide tant qu'il n'a pas été joué. Sert à la purge.</summary>
    public DateTimeOffset? LastPlayedAt { get; private set; }

    /// <summary>Les morceaux du défi, dans l'ordre où on les joue.</summary>
    public IReadOnlyList<ChallengeTrack> Tracks => _tracks;

    /// <summary>
    /// Un défi neuf avec ses morceaux déjà tirés (<see cref="ChallengeDraw"/>). Le titre doit avoir été contrôlé par l'appelant (nom réservé,
    /// caractères) ; il est tronqué à la colonne.
    /// </summary>
    public static Challenge Create(
        string code, Guid creatorId, long playlistId, string playlistTitle, string? playlistCoverUrl, int seed, IReadOnlyList<PlaylistTrack> tracks,
        DateTimeOffset now, string? originReference = null, bool handMade = false, int? playableTracks = null, int? announcedTracks = null)
    {
        ArgumentNullException.ThrowIfNull(tracks);
        if (ChallengeCode.Normalize(code) != code)
            throw new ArgumentException("Code de défi invalide.", nameof(code));
        if (tracks.Count == 0)
            throw new ArgumentException("Un défi a au moins un morceau.", nameof(tracks));

        var title = playlistTitle.Trim();
        var challenge = new Challenge
        {
            Code = code,
            CreatorId = creatorId,
            PlaylistId = playlistId,
            OriginReference = originReference is { Length: > 0 and <= OriginReferenceLength } ? originReference : null,
            HandMade = handMade,
            PlaylistTitle = title.Length > PlaylistTitleLength ? title[..PlaylistTitleLength] : title,
            PlaylistCoverUrl = playlistCoverUrl is { Length: > 0 and <= PlaylistCoverUrlLength } ? playlistCoverUrl : null,
            Seed = seed,
            CreatedAt = now,
            PlayableTracks = playableTracks,
            AnnouncedTracks = announcedTracks,
        };
        for (var i = 0; i < tracks.Count; i++)
            challenge._tracks.Add(new ChallengeTrack(i + 1, tracks[i]));
        return challenge;
    }

    /// <summary>Quelqu'un a joué le défi : il reste vivant pour la purge.</summary>
    public void MarkPlayed(DateTimeOffset now) => LastPlayedAt = now;
}

/// <summary>
/// Un morceau de défi à réaligner : posé au tirage ou à l'envoi en remplacement de <see cref="OriginalTrackId"/> sous l'identifiant <see cref="CurrentTrackId"/>, il doit porter
/// <see cref="TargetTrackId"/> (<paramref name="Artist"/>, <paramref name="Title"/>). <paramref name="Kind"/> : le type du nouveau remplacement ; <c>null</c> quand l'original revient (refus : le morceau
/// n'est plus un remplacement, et <see cref="TargetTrackId"/> est l'original). Jamais de pochette (piège 47) ni d'adresse d'extrait.
/// </summary>
public sealed record TrackRealignment(long OriginalTrackId, long CurrentTrackId, long TargetTrackId, string Artist, string Title, SubstitutionKind? Kind);

/// <summary>Un morceau d'un défi, à sa position. Ni son, ni image : l'identifiant Deezer, le nom, le titre et l'adresse de la pochette (piège 47).</summary>
public sealed class ChallengeTrack
{
    public const int TextLength = 200;

    public const int CoverUrlLength = 300;

    private ChallengeTrack()
    {
    }

    internal ChallengeTrack(int position, PlaylistTrack track)
    {
        Position = position;
        DeezerTrackId = track.DeezerTrackId;
        Artist = Cut(track.Artist, TextLength);
        Title = Cut(track.Title, TextLength);
        DisplayTitle = Cut(track.DisplayTitle, TextLength);
        CoverUrl = track.CoverUrl is { Length: <= CoverUrlLength } url ? url : null;
        Substitution = track.Substitution?.Kind;
        SubstitutedFromTrackId = track.Substitution?.OriginalDeezerTrackId;
    }

    public int ChallengeId { get; private set; }

    /// <summary>De 1 à N, dans l'ordre où on joue.</summary>
    public int Position { get; private set; }

    public long DeezerTrackId { get; private set; }

    /// <summary>Nom de référence pour corriger les réponses.</summary>
    public string Artist { get; private set; } = "";

    /// <summary>Titre brut de Deezer, référence de correction.</summary>
    public string Title { get; private set; } = "";

    /// <summary>Titre montré au joueur, sans parenthèses ni crochets.</summary>
    public string DisplayTitle { get; private set; } = "";

    public string? CoverUrl { get; private set; }

    /// <summary>
    /// Quand Deezer a dit pour la première fois (depuis qu'il était jouable) que ce morceau n'a plus d'extrait ; <c>null</c> s'il n'a jamais été noté muet, ou s'il est redevenu jouable. Ne bloque rien (le défi
    /// est figé, le joueur passe le titre) : sert seulement à prévenir le créateur.
    /// </summary>
    public DateTimeOffset? SilentNotedAt { get; private set; }

    /// <summary>
    /// Ce morceau est la version jouable d'un titre sans extrait (<see cref="SubstitutionKind.SameIsrc"/>, ou une version proche) ; <c>null</c> sinon. Posé au tirage, ou quand
    /// un défi déjà envoyé échange son titre muet contre elle. **Jamais rendu avant la réponse du joueur** (piège 31) : seuls les écrans de réponse le liront (chantier B5).
    /// </summary>
    public SubstitutionKind? Substitution { get; private set; }

    /// <summary>Avec <see cref="Substitution"/> : l'identifiant Deezer du titre remplacé (le premier, si le remplaçant a lui-même été remplacé).</summary>
    public long? SubstitutedFromTrackId { get; private set; }

    internal static string Cut(string text, int max) => text.Length > max ? text[..max] : text;
}

/// <summary>Le lien d'un défi : huit caractères sans ambiguïté (ni 0/O ni 1/I/L), tirés au hasard.</summary>
public static class ChallengeCode
{
    public const int Length = 8;

    public const string Alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

    public static string Generate() => RandomNumberGenerator.GetString(Alphabet, Length);

    /// <summary>Le code tel que le stocke la base (majuscules, espaces retirés), ou <c>null</c> si ce n'est pas un code possible.</summary>
    public static string? Normalize(string? input)
    {
        var code = input?.Trim().ToUpperInvariant();
        return code is { Length: Length } && code.All(c => Alphabet.Contains(c, StringComparison.Ordinal)) ? code : null;
    }
}

/// <summary>Le tirage des morceaux d'un défi : au hasard d'une graine, par la mécanique de Gameplay, parmi les morceaux jouables de la playlist.</summary>
public static class ChallengeDraw
{
    /// <summary>Une graine neuve, à garder avec le défi.</summary>
    public static int NewSeed() => RandomNumberGenerator.GetInt32(int.MaxValue);

    /// <summary>
    /// Les <paramref name="count"/> premiers morceaux du mélange ; la playlist doit en avoir au moins autant (l'appelant le vérifie avant). Avec
    /// <paramref name="lastDrawn"/> (la dernière fois que ce créateur a tiré chaque morceau sur cette playlist), les morceaux jamais tirés passent d'abord,
    /// puis les moins récemment tirés : quand tout a été vu, le tirage reboucle sans le dire. Le mélange de la graine départage les égalités.
    /// </summary>
    public static IReadOnlyList<PlaylistTrack> Pick(
        IReadOnlyList<PlaylistTrack> playable, int count, int seed, ISeededShuffle shuffle, IReadOnlyDictionary<long, DateTimeOffset>? lastDrawn = null)
    {
        ArgumentNullException.ThrowIfNull(playable);
        ArgumentNullException.ThrowIfNull(shuffle);
        ArgumentOutOfRangeException.ThrowIfLessThan(count, 1);
        if (playable.Count < count)
            throw new ArgumentException("Pas assez de morceaux jouables pour tirer le défi.", nameof(playable));
        var shuffled = shuffle.Shuffle(playable, seed);
        // OrderBy est stable : à égalité (jamais tirés, ou tirés dans le même défi), l'ordre du mélange reste.
        IEnumerable<PlaylistTrack> ordered = lastDrawn is { Count: > 0 } ? shuffled.OrderBy(t => lastDrawn.GetValueOrDefault(t.DeezerTrackId, DateTimeOffset.MinValue)) : shuffled;
        return [.. ordered.Take(count)];
    }

    /// <summary>
    /// Combien de morceaux jouables de la playlist ce créateur a déjà vus : ceux de ses défis précédents sur elle, plus ceux qu'il vient de tirer.
    /// </summary>
    public static int CountSeen(IReadOnlyList<PlaylistTrack> playable, IReadOnlyDictionary<long, DateTimeOffset> lastDrawn, IReadOnlyList<PlaylistTrack> drawn)
    {
        ArgumentNullException.ThrowIfNull(playable);
        ArgumentNullException.ThrowIfNull(lastDrawn);
        ArgumentNullException.ThrowIfNull(drawn);
        var drawnIds = drawn.Select(t => t.DeezerTrackId).ToHashSet();
        return playable.Count(t => lastDrawn.ContainsKey(t.DeezerTrackId) || drawnIds.Contains(t.DeezerTrackId));
    }
}

/// <summary>Une playlist de ce créateur, telle que son défi le plus récent la décrit : de quoi la rejouer (<see cref="Code"/> est celui du défi à tirer de nouveau).</summary>
/// <param name="Kind"><c>deezer</c>, <c>spotify</c> (défi bâti depuis un lien Spotify) ou <c>hand</c> (playlist faite à la main).</param>
/// <param name="LastActivityAt">La dernière partie sur un défi de cette playlist, sinon la création du plus récent.</param>
/// <param name="SeenTracks">Combien de morceaux distincts ce créateur a déjà tirés sur cette playlist (tous ses défis).</param>
/// <param name="PlayableTracks">Combien de morceaux jouables elle avait au tirage de son défi le plus récent ; <c>null</c> si ce défi ne l'a pas gardé.</param>
/// <param name="AnnouncedAtDraw">Combien de morceaux le service d'origine annonçait à ce même tirage ; <c>null</c> si inconnu.</param>
/// <param name="OriginReference">L'origine gardée par son défi le plus récent (le lien Spotify canonique) ; <c>null</c> pour Deezer et pour une playlist faite à la main.</param>
public sealed record MyPlaylistRow(
    long PlaylistId, string Code, string Title, string? CoverUrl, string Kind, DateTimeOffset LastActivityAt, int SeenTracks = 0, int? PlayableTracks = null,
    int? AnnouncedAtDraw = null, string? OriginReference = null, int SentSilentTracks = 0);

/// <summary>Où en est ce créateur sur une playlist, pour la fin de sa partie : combien de morceaux il a vus, et son meilleur score avant celle-ci.</summary>
/// <param name="SeenTracks">Les morceaux distincts qu'il a déjà tirés sur la playlist (le défi en cours compris).</param>
/// <param name="PreviousBest">Le meilleur score de ses autres parties terminées sur cette playlist ; <c>null</c> s'il n'en a pas.</param>
public sealed record PlaylistProgress(int SeenTracks, int? PreviousBest);

/// <summary>L'accès aux défis. Pas de repository générique : chaque méthode dit ce qu'elle sert.</summary>
public interface IChallengeStore
{
    void Add(Challenge challenge);

    /// <summary>Le défi de ce lien, ses morceaux compris, ou <c>null</c>.</summary>
    Task<Challenge?> FindByCodeAsync(string code, CancellationToken ct);

    /// <summary>Le défi de cet identifiant (celui d'une partie), ses morceaux compris, ou <c>null</c>.</summary>
    Task<Challenge?> FindAsync(int id, CancellationToken ct);

    /// <summary>Le code est déjà pris : à vérifier avant d'en proposer un tiré au hasard.</summary>
    Task<bool> CodeExistsAsync(string code, CancellationToken ct);

    /// <summary>
    /// Verrou de la transaction en cours, propre à ce créateur : deux créations simultanées (double clic) ne dépassent pas la limite de défis. Exige une
    /// transaction (celle de Wolverine).
    /// </summary>
    Task LockCreatorAsync(Guid creatorId, CancellationToken ct);

    /// <summary>
    /// Pour chaque morceau déjà tiré par ce créateur sur cette playlist (ses défis précédents, tous), la date du plus récent défi qui le contient : de quoi
    /// tirer d'abord les jamais vus, puis les moins récents (« Tirer 5 autres »), et compter les morceaux vus.
    /// </summary>
    Task<IReadOnlyDictionary<long, DateTimeOffset>> LastDrawnByCreatorAsync(Guid creatorId, long playlistId, CancellationToken ct);

    /// <summary>
    /// Les playlists de ce créateur, une par playlist (<see cref="Challenge.PlaylistId"/>), décrites par leur défi le plus récent, de la plus récemment
    /// active à la moins récente.
    /// </summary>
    Task<IReadOnlyList<MyPlaylistRow>> PlaylistsOfCreatorAsync(Guid creatorId, CancellationToken ct);

    /// <summary>
    /// Où en est ce créateur sur la playlist de ce défi : ses morceaux vus et son meilleur score, **sans** la partie de ce défi (le front prend le plus grand de
    /// ce score et de celui de la partie qui se termine).
    /// </summary>
    Task<PlaylistProgress> ProgressOfCreatorAsync(Guid creatorId, long playlistId, int excludedChallengeId, CancellationToken ct);

    /// <summary>
    /// Note l'état des extraits dans les défis de ce créateur sur cette playlist : <paramref name="silent"/> (Deezer dit sans extrait) reçoivent la date (celle de la première fois : elle n'est pas réécrite), <paramref name="playable"/>
    /// (une adresse est revenue) la perdent. Un morceau sur lequel Deezer n'a pas répondu n'est dans aucune des deux listes (piège 16). Écriture immédiate.
    /// </summary>
    Task NoteSilentTracksAsync(Guid creatorId, long playlistId, IReadOnlyCollection<long> silent, IReadOnlyCollection<long> playable, DateTimeOffset now, CancellationToken ct);

    /// <summary>
    /// Échange, dans ce défi déjà envoyé, chaque titre muet qui a une version jouable contre elle (identifiant, artiste, titre, pochette vidée, type du remplacement, date de muet effacée).
    /// **Rien ne change si une partie est en cours sur ce défi** (une partie en cours ne change jamais de morceau), ni pour un remplaçant déjà dans le défi. Rend les identifiants des titres échangés (les autres restent dans le défi).
    /// Écriture immédiate.
    /// </summary>
    Task<IReadOnlySet<long>> SubstituteTracksAsync(int challengeId, IReadOnlyCollection<SubstitutionInfo> substitutions, CancellationToken ct);

    /// <summary>
    /// Réaligne, dans ce défi déjà envoyé, des morceaux posés en remplacement d'un titre muet sur la décision de l'admin (un remplacement refusé ou changé) : chacun reprend le titre
    /// que Catalogue lui donne aujourd'hui (le nouveau remplaçant, ou l'original refusé qui redevient muet). **Rien ne change si une partie est en cours sur ce défi, ni pour un rang auquel quelqu'un a déjà
    /// répondu** (les gardes sont dans l'UPDATE même), ni si le morceau visé est déjà dans le défi, ni si la ligne n'est plus le remplacement de cet original. Les morceaux du défi déjà chargés qui devaient
    /// bouger sont relus, qu'une ligne ait changé ou non : l'appelant voit le défi réaligné, même par une requête simultanée.
    /// Rend les identifiants que les morceaux portaient avant (<see cref="TrackRealignment.CurrentTrackId"/>). Écriture immédiate.
    /// </summary>
    Task<IReadOnlySet<long>> RealignTracksAsync(int challengeId, IReadOnlyCollection<TrackRealignment> realignments, CancellationToken ct);

    /// <summary>Renomme tous les défis de ce créateur sur cette playlist (le nom est cosmétique : aucun morceau ne change). Écriture immédiate.</summary>
    Task RenamePlaylistAsync(Guid creatorId, long playlistId, string title, CancellationToken ct);

    /// <summary>Combien de défis ce joueur a créés et qui existent encore (la limite par compte).</summary>
    Task<int> CountByCreatorAsync(Guid creatorId, CancellationToken ct);

    /// <summary>
    /// Verrou de la transaction en cours, commun à toutes les créations : deux créations simultanées ne tirent pas le même code (l'index unique ne
    /// servirait qu'à refuser la seconde par un 500). Se relâche à la validation, après l'ajout du défi. Exige une transaction (celle de Wolverine).
    /// </summary>
    Task LockCodeAllocationAsync(CancellationToken ct);

    /// <summary>
    /// Supprime les défis sans partie depuis <paramref name="cutoff"/> (la dernière partie, sinon la création), leurs morceaux et leurs parties avec
    /// (cascade). Rend le nombre de défis supprimés.
    /// </summary>
    Task<int> DeleteUnplayedSinceAsync(DateTimeOffset cutoff, CancellationToken ct);

    /// <summary>
    /// Ce que supprimer cette playlist emporterait chez d'autres joueurs : les défis de ce créateur sur elle déjà joués par des amis, ceux proposés à un groupe qui est encore actif à <paramref name="now"/>, et
    /// les parties de ces amis (celles du créateur ne comptent pas). Lecture seule.
    /// </summary>
    Task<DeletionImpact> DeletionImpactAsync(Guid creatorId, long playlistId, DateTimeOffset now, CancellationToken ct);

    /// <summary>
    /// Supprime tous les défis de ce créateur sur cette playlist, leurs morceaux, leurs parties (les siennes et celles des amis) et leurs défis de groupe avec (cascade). Rend le nombre de défis supprimés.
    /// Écriture immédiate, dans la transaction de l'appelant.
    /// </summary>
    Task<int> DeleteOfCreatorAsync(Guid creatorId, long playlistId, CancellationToken ct);
}

/// <summary>Ce que la suppression d'une playlist emporterait chez d'autres joueurs (le message d'avertissement l'annonce ; tout à zéro : rien à dire).</summary>
/// <param name="LinksPlayed">Les défis de la playlist déjà joués par au moins un autre joueur.</param>
/// <param name="ActiveGroupChallenges">Les défis proposés à un groupe qui ne sont ni clos ni arrivés à leur date de fin.</param>
/// <param name="FriendSessions">Les parties des autres joueurs sur ces défis, effacées avec leurs scores.</param>
public sealed record DeletionImpact(int LinksPlayed, int ActiveGroupChallenges, int FriendSessions)
{
    public bool IsEmpty => LinksPlayed == 0 && ActiveGroupChallenges == 0 && FriendSessions == 0;
}
