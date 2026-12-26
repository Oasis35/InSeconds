namespace InSeconds.Api.Modules.Catalogue.Domain;

/// <summary>Où en est la lecture d'un candidat chez Deezer.</summary>
public enum CandidateStatus : short
{
    /// <summary>Importé, pas encore lu chez Deezer (ou Deezer n'a pas répondu : il sera relu).</summary>
    Pending = 0,

    /// <summary>Lu : artiste, titre, année, rang et état de l'extrait sont connus.</summary>
    Ready = 1,

    /// <summary>Deezer ne connaît pas (ou plus) ce morceau.</summary>
    NotFound = 2,
}

/// <summary>D'où vient un candidat du sas.</summary>
public enum CandidateSource : short
{
    /// <summary>Importé ou posé à la main par l'admin.</summary>
    Manual = 0,

    /// <summary>Suggéré par le passage de suggestion (playlists éditoriales et palmarès Deezer).</summary>
    Suggestion = 1,

    /// <summary>Proposé par un contributeur (<c>POST /api/catalogue/contrib/proposals</c>).</summary>
    Contributor = 2,
}

/// <summary>Où en est la recherche du clip YouTube d'un candidat (piège 56 : seul l'identifiant de la vidéo est gardé).</summary>
public enum ClipState : short
{
    /// <summary>Un clip a été trouvé sans ambiguïté (ou posé à la main par l'admin).</summary>
    Found = 0,

    /// <summary>Plusieurs clips plausibles : le premier est gardé, l'admin tranche.</summary>
    Ambiguous = 1,

    /// <summary>Aucun clip trouvé : la recherche est retentée dans la limite des essais.</summary>
    Missing = 2,

    /// <summary>L'admin a retiré le clip : il n'est plus cherché.</summary>
    Cleared = 3,
}

/// <summary>
/// Un morceau en attente de décision, dans le sas de l'admin : il n'est pas dans le pool, donc jamais tiré. L'admin l'écoute, puis l'ajoute au
/// pool (il quitte alors le sas) ou l'écarte (il reste, écarté, pour ne pas être importé de nouveau). Seules les métadonnées de Deezer sont
/// gardées, comme pour un morceau du pool (piège 47).
/// </summary>
public sealed class Candidate
{
    /// <summary>La longueur de la colonne de priorité.</summary>
    public const int MaxPriorityLength = 1;

    /// <summary>Le nombre de candidats qu'un import accepte d'un coup.</summary>
    public const int MaxImport = 1000;

    private Candidate()
    {
    }

    /// <summary>Attribué dès l'ajout (séquence), pour que les messages de lecture le portent avant l'enregistrement.</summary>
    public int Id { get; private set; }

    public long DeezerTrackId { get; private set; }

    /// <summary>« A », « B » ou « C » si l'import en donnait une (indication de l'admin, jamais calculée) ; vide : sans priorité.</summary>
    public string? Priority { get; private set; }

    public CandidateStatus Status { get; private set; }

    public string? Artist { get; private set; }

    public string? Title { get; private set; }

    public string? CoverHash { get; private set; }

    public short? ReleaseYear { get; private set; }

    public int? Rank { get; private set; }

    public PreviewStatus PreviewStatus { get; private set; }

    public long? AlbumId { get; private set; }

    /// <summary>La durée du morceau entier chez Deezer, en secondes. Vide : inconnue (pas encore lue, ou Deezer ne la donne pas).</summary>
    public int? DurationSeconds { get; private set; }

    /// <summary>L'artiste chez Deezer, lu avec le morceau : de quoi demander ses fans. Vide tant que le morceau n'a pas été lu (ou relu depuis l'ajout de la colonne).</summary>
    public long? ArtistId { get; private set; }

    /// <summary>
    /// Les fans de l'artiste chez Deezer. Vide : inconnu (pas encore lus, ou Deezer n'a pas répondu), jamais zéro par défaut ; zéro est une vraie
    /// réponse de Deezer.
    /// </summary>
    public int? ArtistFans { get; private set; }

    /// <summary>Dans combien de playlists suivies le morceau figurait quand la tâche de suggestion l'a déposé ; vide pour un morceau manuel ou proposé par un contributeur.</summary>
    public int? PlaylistCount { get; private set; }

    /// <summary>La longueur d'un identifiant de vidéo YouTube.</summary>
    public const int YoutubeVideoIdLength = 11;

    /// <summary>L'identifiant de la vidéo YouTube du clip, seule donnée YouTube gardée (piège 56). Vide : pas de clip.</summary>
    public string? YoutubeVideoId { get; private set; }

    /// <summary>Où en est la recherche du clip ; vide : jamais cherché.</summary>
    public ClipState? YoutubeState { get; private set; }

    /// <summary>La dernière fois que la recherche ou la vérification du clip a répondu.</summary>
    public DateTimeOffset? YoutubeCheckedAt { get; private set; }

    /// <summary>Combien de recherches ont déjà été faites pour ce candidat.</summary>
    public short YoutubeSearchAttempts { get; private set; }

    /// <summary>Le code ISRC lu chez Deezer : ce qui est envoyé à MusicBrainz.</summary>
    public string? Isrc { get; private set; }

    /// <summary>La fiche MusicBrainz retenue ; vide : pas demandée, ou code inconnu de MusicBrainz.</summary>
    public Guid? MusicBrainzRecordingId { get; private set; }

    /// <summary>L'année de première sortie selon MusicBrainz (l'année du candidat reste celle de Deezer).</summary>
    public short? MusicBrainzYear { get; private set; }

    /// <summary>Le pays de l'artiste selon MusicBrainz (deux lettres).</summary>
    public string? MusicBrainzCountry { get; private set; }

    /// <summary>MusicBrainz dit que l'enregistrement est une reprise.</summary>
    public bool MusicBrainzIsCover { get; private set; }

    /// <summary>MusicBrainz dit que l'enregistrement est un live.</summary>
    public bool MusicBrainzIsLive { get; private set; }

    /// <summary>Quand MusicBrainz a répondu (avec ou sans information) ; vide : à demander.</summary>
    public DateTimeOffset? MusicBrainzCheckedAt { get; private set; }

    /// <summary>D'où vient le candidat ; l'écran de l'admin pourra filtrer dessus.</summary>
    public CandidateSource Source { get; private set; }

    public DateTimeOffset CreatedAt { get; private set; }

    public DateTimeOffset? ReadAt { get; private set; }

    /// <summary>Écarté par l'admin : il n'est plus proposé tant qu'il n'est pas remis.</summary>
    public DateTimeOffset? DismissedAt { get; private set; }

    /// <summary>L'ajout au pool est demandé et pas encore fait (il passe par des messages espacés, pour le quota de Deezer).</summary>
    public DateTimeOffset? AddRequestedAt { get; private set; }

    /// <summary>
    /// Soumis au vote des contributeurs depuis cet instant ; vide : pas au vote. Retirer le vote ne supprime aucune voix (la remise au vote les
    /// retrouve) ; l'ajout au pool supprime le candidat et ses voix, l'historique des votes reste (<see cref="CandidateVoteHistory"/>).
    /// </summary>
    public DateTimeOffset? VoteOpenedAt { get; private set; }

    public bool IsDismissed => DismissedAt is not null;

    public bool IsInVote => VoteOpenedAt is not null;

    public static Candidate Create(long deezerTrackId, string? priority, DateTimeOffset now)
    {
        if (deezerTrackId <= 0)
            throw new ArgumentOutOfRangeException(nameof(deezerTrackId));
        var candidate = new Candidate { DeezerTrackId = deezerTrackId, CreatedAt = now };
        candidate.SetPriority(priority);
        return candidate;
    }

    /// <summary>Un candidat suggéré par la tâche : même chose qu'un import, avec son origine (lu ensuite chez Deezer, par lots espacés).</summary>
    public static Candidate CreateSuggested(long deezerTrackId, DateTimeOffset now, int? playlistCount = null)
    {
        var candidate = Create(deezerTrackId, null, now);
        candidate.Source = CandidateSource.Suggestion;
        candidate.PlaylistCount = playlistCount;
        return candidate;
    }

    /// <summary>Un candidat proposé par un contributeur, déjà lu chez Deezer (la proposition vérifie le morceau chez Deezer avant de le déposer).</summary>
    public static Candidate CreateContributed(TrackMetadata metadata, DateTimeOffset now)
    {
        var candidate = Create(metadata.DeezerTrackId, null, now);
        candidate.Source = CandidateSource.Contributor;
        candidate.RecordRead(metadata, now);
        return candidate;
    }

    /// <summary>Un candidat posé par l'admin depuis la recherche Deezer, déjà lu (le morceau vient d'être relu chez Deezer).</summary>
    public static Candidate CreateManualRead(TrackMetadata metadata, DateTimeOffset now)
    {
        var candidate = Create(metadata.DeezerTrackId, null, now);
        candidate.RecordRead(metadata, now);
        return candidate;
    }

    /// <summary>Une priorité valide : « A », « B » ou « C » (casse ignorée).</summary>
    public static bool IsValidPriority(string? priority) => priority is null or "" || priority.Trim().ToUpperInvariant() is "A" or "B" or "C";

    /// <summary>Pose la priorité (ou la retire : <c>null</c> ou vide).</summary>
    public void SetPriority(string? priority)
    {
        if (!IsValidPriority(priority))
            throw new ArgumentException("Une priorité est A, B ou C.", nameof(priority));
        Priority = string.IsNullOrWhiteSpace(priority) ? null : priority.Trim().ToUpperInvariant();
    }

    /// <summary>Note ce que Deezer a répondu : le morceau est lu.</summary>
    public void RecordRead(TrackMetadata metadata, DateTimeOffset now)
    {
        Status = CandidateStatus.Ready;
        Artist = metadata.Artist;
        Title = metadata.Title;
        CoverHash = metadata.CoverHash;
        ReleaseYear = metadata.ReleaseYear;
        Rank = metadata.Rank;
        PreviewStatus = metadata.Preview;
        AlbumId = metadata.AlbumId;
        DurationSeconds = metadata.DurationSeconds;
        // Un autre artiste que celui dont les fans étaient lus : ses fans ne sont plus ceux de ce morceau.
        if (ArtistId != metadata.ArtistId)
            ArtistFans = null;
        ArtistId = metadata.ArtistId;
        RecordIsrc(metadata.Isrc);
        ReadAt = now;
    }

    /// <summary>Note le code lu chez Deezer. Un autre code que celui connu remet MusicBrainz à demander ; vide ou mal formé : ignoré.</summary>
    public void RecordIsrc(string? isrc)
    {
        if (isrc is not { Length: Track.IsrcLength } || isrc == Isrc)
            return;

        Isrc = isrc;
        RecordMusicBrainz(null, null, null, false, false, null);
    }

    /// <summary>Note la réponse de MusicBrainz (tout vide : il ne connaît pas le code, ou le morceau n'en a pas).</summary>
    public void RecordMusicBrainz(Guid? recordingId, int? year, string? country, bool isCover, bool isLive, DateTimeOffset? checkedAt)
    {
        MusicBrainzRecordingId = recordingId;
        MusicBrainzYear = year is > 0 and <= short.MaxValue ? (short)year : null;
        MusicBrainzCountry = country is { Length: Track.CountryLength } ? country : null;
        MusicBrainzIsCover = isCover;
        MusicBrainzIsLive = isLive;
        MusicBrainzCheckedAt = checkedAt;
    }

    /// <summary>Note les fans de l'artiste que Deezer vient de donner.</summary>
    public void RecordArtistFans(int fans) => ArtistFans = Math.Max(0, fans);

    /// <summary>Lu, pas écarté, et les fans de l'artiste ne sont pas connus : la lecture des fans doit passer.</summary>
    public bool NeedsArtistFans => Status == CandidateStatus.Ready && ArtistFans is null && !IsDismissed;

    /// <summary>Le morceau doit être relu chez Deezer avant de lire ses fans : pas encore lu, ou lu sans que l'artiste soit noté.</summary>
    public bool NeedsTrackRead => Status == CandidateStatus.Pending || (Status == CandidateStatus.Ready && ArtistId is null);

    /// <summary>Après combien de temps un clip introuvable est cherché de nouveau.</summary>
    public static readonly TimeSpan ClipRetryDelay = TimeSpan.FromDays(7);

    /// <summary>Combien de recherches au plus pour un clip introuvable.</summary>
    public const int ClipMaxAttempts = 2;

    /// <summary>La recherche automatique peut écrire : aucun identifiant posé, et jamais cherché ou introuvable (jamais sur le choix de l'admin).</summary>
    public bool CanRecordClipSearch => YoutubeVideoId is null && YoutubeState is (null or ClipState.Missing);

    /// <summary>
    /// Note le résultat d'une recherche de clip : un essai de plus, vérification datée. Introuvable n'a jamais d'identifiant ; trouvé et ambigu en exigent un.
    /// Sans effet quand l'admin a déjà posé ou retiré un clip entre-temps (<see cref="CanRecordClipSearch"/>).
    /// </summary>
    public void RecordClipSearch(ClipState state, string? videoId, DateTimeOffset now)
    {
        if (state is not (ClipState.Found or ClipState.Ambiguous or ClipState.Missing))
            throw new ArgumentOutOfRangeException(nameof(state), state, "Une recherche ne rend que trouvé, ambigu ou introuvable.");
        if (state != ClipState.Missing && string.IsNullOrEmpty(videoId))
            throw new ArgumentException("Un clip trouvé ou ambigu a un identifiant de vidéo.", nameof(videoId));
        if (!CanRecordClipSearch)
            return;

        YoutubeState = state;
        YoutubeVideoId = state == ClipState.Missing ? null : videoId;
        YoutubeCheckedAt = now;
        YoutubeSearchAttempts++;
    }

    /// <summary>Pose le clip choisi par l'admin : trouvé, essais remis à zéro.</summary>
    public void SetClip(string videoId, DateTimeOffset now)
    {
        if (videoId is not { Length: YoutubeVideoIdLength })
            throw new ArgumentException("Un identifiant de vidéo YouTube fait 11 caractères.", nameof(videoId));
        YoutubeVideoId = videoId;
        YoutubeState = ClipState.Found;
        YoutubeSearchAttempts = 0;
        YoutubeCheckedAt = now;
    }

    /// <summary>Retire le clip : l'identifiant est effacé, l'état devient <see cref="ClipState.Cleared"/> (plus cherché).</summary>
    public void RemoveClip(DateTimeOffset now)
    {
        YoutubeVideoId = null;
        YoutubeState = ClipState.Cleared;
        YoutubeCheckedAt = now;
    }

    /// <summary>Note que Deezer ne connaît pas ce morceau.</summary>
    public void RecordNotFound(DateTimeOffset now)
    {
        Status = CandidateStatus.NotFound;
        ReadAt = now;
    }

    /// <summary>Écarte le candidat, ou le remet (<paramref name="dismissed"/> faux).</summary>
    public void SetDismissed(bool dismissed, DateTimeOffset now) => DismissedAt = dismissed ? DismissedAt ?? now : null;

    /// <summary>Peut être soumis au vote : lu, avec un extrait (les votants l'écoutent), ni écarté ni déjà en cours d'ajout.</summary>
    public bool CanBeVotedOn(DateTimeOffset now) => CanBeAdded(now);

    /// <summary>Soumet le candidat au vote (sans effet s'il l'est déjà : la date d'ouverture ne bouge pas).</summary>
    public void OpenVote(DateTimeOffset now) => VoteOpenedAt ??= now;

    /// <summary>Retire le candidat du vote ; ses voix sont gardées.</summary>
    public void CloseVote() => VoteOpenedAt = null;

    /// <summary>Au-delà de ce délai, une demande d'ajout restée sans suite (le message a échoué, par exemple) est considérée comme perdue : le candidat peut être redemandé.</summary>
    public static readonly TimeSpan AddRequestTimeout = TimeSpan.FromMinutes(10);

    public void RequestAdd(DateTimeOffset now) => AddRequestedAt = now;

    /// <summary>L'ajout au pool est demandé, depuis moins de <see cref="AddRequestTimeout"/>, et pas encore fait.</summary>
    public bool IsAdding(DateTimeOffset now) => IsAddingAt(AddRequestedAt, now);

    public static bool IsAddingAt(DateTimeOffset? requestedAt, DateTimeOffset now) => requestedAt is { } at && now - at < AddRequestTimeout;

    /// <summary>Peut être ajouté au pool : lu, avec un extrait, ni écarté ni déjà en cours d'ajout.</summary>
    public bool CanBeAdded(DateTimeOffset now) => Status == CandidateStatus.Ready && PreviewStatus == PreviewStatus.Available && !IsDismissed && !IsAdding(now);

    /// <summary>Les informations du morceau, telles que le pool les garde (valable une fois le candidat lu).</summary>
    public TrackMetadata ToMetadata() =>
        new(DeezerTrackId, Artist ?? string.Empty, Title ?? string.Empty, CoverHash, ReleaseYear, Rank, PreviewStatus, AlbumId, ArtistId, DurationSeconds);
}
