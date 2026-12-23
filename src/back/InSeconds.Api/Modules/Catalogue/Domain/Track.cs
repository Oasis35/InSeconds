namespace InSeconds.Api.Modules.Catalogue.Domain;

/// <summary>Les informations d'un morceau chez Deezer, au moment de l'ajout ou de l'actualisation.</summary>
/// <param name="CoverHash">Hash de la pochette seulement : l'adresse se reconstruit avec <c>Catalogue:CoverUrlTemplate</c>.</param>
/// <param name="Preview">L'état de l'extrait lu dans la même réponse : <see cref="PreviewStatus.Available"/> ou <see cref="PreviewStatus.Missing"/>.</param>
/// <param name="AlbumId">L'album chez Deezer, lu dans la même réponse : c'est lui qui porte les genres du morceau.</param>
/// <param name="ArtistId">L'artiste chez Deezer, lu dans la même réponse : le sas en tire les fans de l'artiste ; le pool ne le garde pas.</param>
public sealed record TrackMetadata(
    long DeezerTrackId, string Artist, string Title, string? CoverHash, short? ReleaseYear, int? Rank, PreviewStatus Preview, long? AlbumId, long? ArtistId = null, int? DurationSeconds = null);

/// <summary>
/// Un morceau du pool : ce que le jeu fait écouter, avec son extrait, son année, son rang
/// Deezer. Les noms (<see cref="Artist"/>, <see cref="Title"/>) sont la référence de correction des réponses.
/// Rien ne le lie à un défi : l'usage (dernier jour, nombre d'utilisations) se calcule dans Daily et
/// s'obtient par <c>ITrackUsage</c>.
/// </summary>
public sealed class Track
{
    private readonly List<Genre> _genres = [];
    private readonly List<Theme> _themes = [];

    private Track()
    {
    }

    /// <summary>Attribué dès l'ajout (séquence), pour figurer dans la réponse avant l'enregistrement.</summary>
    public int Id { get; private set; }

    public long DeezerTrackId { get; private set; }

    public string Artist { get; private set; } = null!;

    public string Title { get; private set; } = null!;

    public string? CoverHash { get; private set; }

    /// <summary>
    /// Autres titres acceptés comme bonne réponse (« 22h31 - Titre » pour « Titre »), saisis par l'admin ; vide : aucun. Jamais montrés
    /// au joueur : seul <see cref="Title"/> (nettoyé) l'est.
    /// </summary>
    public string[] AltTitles { get; private set; } = [];

    public short? ReleaseYear { get; private set; }

    /// <summary>Le pays de rattachement de l'artiste chez MusicBrainz (ISO 3166-1, deux lettres) ; vide tant qu'il n'est pas connu.</summary>
    public string? ArtistCountry { get; private set; }

    /// <summary>Le code de l'enregistrement, lu chez Deezer par le contrôle des extraits ; vide tant qu'il ne l'est pas.</summary>
    public string? Isrc { get; private set; }

    /// <summary>Quand MusicBrainz a répondu pour ce code (avec ou sans information) ; vide : à demander.</summary>
    public DateTimeOffset? MusicBrainzCheckedAt { get; private set; }

    /// <summary>Rang (popularité) chez Deezer.</summary>
    public int? DeezerRank { get; private set; }

    public DateTimeOffset? RankUpdatedAt { get; private set; }

    /// <summary>L'album chez Deezer : les genres se lisent sur lui (un appel par album, pas par morceau).</summary>
    public long? AlbumId { get; private set; }

    /// <summary>
    /// Quand les genres de l'album ont été lus chez Deezer, **même s'il n'en a aucun** (album supprimé, ou sans genre) : vide, ils ne sont
    /// pas encore connus et le contrôle nocturne les rattrape ; renseigné, ils ne sont plus redemandés.
    /// </summary>
    public DateTimeOffset? GenresCheckedAt { get; private set; }

    /// <summary>
    /// Les genres ont été saisis à la main par l'admin (Deezer n'en donnait pas) : une lecture de Deezer qui en rend les remplace, une lecture
    /// vide les laisse, et le contrôle nocturne les relit chaque mois (<see cref="GenresNeedReading"/>).
    /// </summary>
    public bool GenresManual { get; private set; }

    /// <summary>
    /// Les thèmes que l'admin a associés au morceau (des <see cref="Theme"/> de sa liste, plusieurs possibles), vides : aucun. À part des genres :
    /// ni Deezer ni le contrôle nocturne n'y touchent.
    /// </summary>
    public IReadOnlyCollection<Theme> Themes => _themes;

    /// <summary>Les genres de l'album du morceau, vides tant qu'ils n'ont pas été lus ou si l'album n'en a pas.</summary>
    public IReadOnlyCollection<Genre> Genres => _genres;

    public PreviewStatus PreviewStatus { get; private set; }

    public DateTimeOffset? PreviewCheckedAt { get; private set; }

    /// <summary>
    /// Depuis quand l'extrait est connu comme manquant : posée au passage à <see cref="PreviewStatus.Missing"/> (ou au premier contrôle qui
    /// trouve déjà un morceau manquant sans date), **gardée** tant qu'il le reste, effacée dès que l'extrait redevient disponible. Vide si
    /// l'extrait n'est pas manquant. Elle sépare le couac d'une nuit du vrai manque.
    /// </summary>
    public DateTimeOffset? PreviewMissingSince { get; private set; }

    /// <summary>
    /// La forme de l'extrait (barres et basses, environ 2 Ko, blob versionné de <c>InSeconds.Waveform</c>), calculée par l'API et envoyée avec le
    /// morceau. Vide tant qu'elle n'est pas calculée : le navigateur calcule alors la sienne. Seulement des nombres, jamais d'audio (piège 47).
    /// </summary>
    public byte[]? Waveform { get; private set; }

    /// <summary>
    /// Le nom du fichier de l'extrait dont la forme a été tirée (la partie de l'adresse Deezer avant le <c>?</c>, un md5 du contenu) : un autre nom
    /// veut dire que Deezer a remplacé l'extrait et que la forme est périmée.
    /// </summary>
    public string? WaveformSource { get; private set; }

    public DateTimeOffset? WaveformComputedAt { get; private set; }

    /// <summary>Retiré du tirage par l'admin (reste dans le pool, réactivable).</summary>
    public DateTimeOffset? DisabledAt { get; private set; }

    public DateTimeOffset CreatedAt { get; private set; }

    public DateTimeOffset? UpdatedAt { get; private set; }

    public bool IsDisabled => DisabledAt is not null;

    public bool HasPreview => PreviewStatus == PreviewStatus.Available;

    public static Track Create(TrackMetadata metadata, DateTimeOffset now)
    {
        var track = new Track { CreatedAt = now };
        track.Apply(metadata, now);
        return track;
    }

    /// <summary>
    /// Corrige l'artiste et le titre (faute, nom Deezer peu reconnaissable), à tout moment, défi du jour
    /// compris : les réponses déjà enregistrées gardent leur verdict, les suivantes sont corrigées avec le
    /// nouveau nom. L'identifiant Deezer ne change pas.
    /// </summary>
    public void Rename(string artist, string title, DateTimeOffset now)
    {
        // Les deux noms sont vérifiés avant d'en changer un : un refus ne laisse rien à moitié modifié.
        var newArtist = RequireText(artist, nameof(artist));
        var newTitle = RequireText(title, nameof(title));
        Artist = newArtist;
        Title = newTitle;
        UpdatedAt = now;
    }

    /// <summary>Nombre d'autres titres au plus (au-delà, le titre de référence est à revoir).</summary>
    public const int MaxAltTitles = 5;

    /// <summary>
    /// Remplace les titres alternatifs : espaces rognés, vides, doublons (sans la casse) et copie du titre de référence écartés.
    /// Longueur du titre (300) et nombre (<see cref="MaxAltTitles"/>) bornés, comme le validateur de la route.
    /// </summary>
    public void SetAltTitles(IEnumerable<string> altTitles, DateTimeOffset now)
    {
        ArgumentNullException.ThrowIfNull(altTitles);
        var cleaned = altTitles
            .Select(t => t?.Trim() ?? "")
            .Where(t => t.Length > 0 && !string.Equals(t, Title, StringComparison.OrdinalIgnoreCase))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToArray();
        if (cleaned.Length > MaxAltTitles || cleaned.Any(t => t.Length > 300))
            throw new ArgumentException("Trop de titres alternatifs, ou trop longs.", nameof(altTitles));

        AltTitles = cleaned;
        UpdatedAt = now;
    }

    /// <summary>Retire le morceau du tirage. Sans effet s'il l'est déjà.</summary>
    public void Disable(DateTimeOffset now)
    {
        if (IsDisabled)
            return;

        DisabledAt = now;
        UpdatedAt = now;
    }

    /// <summary>Remet le morceau dans le tirage. Sans effet s'il n'est pas désactivé.</summary>
    public void Enable(DateTimeOffset now)
    {
        if (!IsDisabled)
            return;

        DisabledAt = null;
        UpdatedAt = now;
    }

    /// <summary>
    /// Note le résultat d'un contrôle de l'extrait. <see cref="PreviewCheck.Unavailable"/> ne change rien, pas
    /// même la date du contrôle : l'état du morceau reste celui du dernier contrôle réussi (piège 16).
    /// </summary>
    /// <returns>Vrai si l'état de l'extrait a changé.</returns>
    public bool RecordPreviewCheck(PreviewCheck check, DateTimeOffset now)
    {
        if (check == PreviewCheck.Unavailable)
            return false;

        var status = check == PreviewCheck.Available ? PreviewStatus.Available : PreviewStatus.Missing;
        var changed = PreviewStatus != status;
        SetPreviewStatus(status, now);
        PreviewCheckedAt = now;
        if (changed)
            UpdatedAt = now;
        return changed;
    }

    /// <summary>
    /// Pose l'état de l'extrait et la date « manquant depuis » qui l'accompagne : gardée si le morceau l'était déjà (sauf si elle manquait :
    /// elle prend alors la date de ce contrôle), effacée quand il ne l'est plus.
    /// </summary>
    private void SetPreviewStatus(PreviewStatus status, DateTimeOffset now)
    {
        PreviewStatus = status;
        PreviewMissingSince = status == PreviewStatus.Missing ? PreviewMissingSince ?? now : null;
    }

    /// <summary>
    /// La forme est à (re)calculer : elle manque, elle est d'une version plus ancienne que <paramref name="currentVersion"/> (le premier octet du blob), ou
    /// l'extrait actuel n'est plus celui dont elle a été tirée (<paramref name="previewFile"/> : son nom de fichier chez Deezer).
    /// </summary>
    public bool NeedsWaveform(byte currentVersion, string previewFile) =>
        Waveform is not { Length: > 0 } || Waveform[0] != currentVersion || !string.Equals(WaveformSource, previewFile, StringComparison.Ordinal);

    /// <summary>Note la forme calculée de l'extrait dont le fichier s'appelle <paramref name="previewFile"/>.</summary>
    public void RecordWaveform(byte[] waveform, string previewFile, DateTimeOffset now)
    {
        ArgumentNullException.ThrowIfNull(waveform);
        if (waveform.Length == 0)
            throw new ArgumentException("La forme ne peut pas être vide.", nameof(waveform));

        Waveform = waveform;
        WaveformSource = RequireText(previewFile, nameof(previewFile));
        WaveformComputedAt = now;
    }

    public void RecordRank(int rank, DateTimeOffset now)
    {
        DeezerRank = rank;
        RankUpdatedAt = now;
    }

    /// <summary>
    /// Note l'album lu chez Deezer. Un autre album que celui connu efface les genres (ils étaient ceux de l'ancien) et les remet à lire.
    /// </summary>
    public void RecordAlbum(long? albumId)
    {
        if (albumId is null || albumId == AlbumId)
            return;

        AlbumId = albumId;
        GenresCheckedAt = null;
        GenresManual = false;
        _genres.Clear();
    }

    /// <summary>Longueur d'un code ISRC.</summary>
    public const int IsrcLength = 12;

    /// <summary>Longueur d'un code de pays.</summary>
    public const int CountryLength = 2;

    /// <summary>Aucun enregistrement n'est plus ancien : une date inférieure est une erreur de saisie.</summary>
    private const int OldestRecordingYear = 1900;

    /// <summary>Note le code lu chez Deezer. Un autre code que celui connu remet l'année à vérifier ; vide ou mal formé : ignoré.</summary>
    public void RecordIsrc(string? isrc)
    {
        if (isrc is not { Length: IsrcLength } || isrc == Isrc)
            return;

        Isrc = isrc;
        MusicBrainzCheckedAt = null;
    }

    /// <summary>Le morceau est à demander à MusicBrainz : jamais vérifiée, ou depuis plus de <paramref name="maxAge"/>.</summary>
    public bool NeedsMusicBrainz(DateTimeOffset now, TimeSpan maxAge) =>
        Isrc is not null && (MusicBrainzCheckedAt is null || now - MusicBrainzCheckedAt.Value >= maxAge);

    /// <summary>
    /// La réponse de MusicBrainz (<c>null</c> : il ne sait pas). Deezer date souvent la réédition : une année plus ancienne remplace la sienne,
    /// jamais une plus récente. Un pays connu n'est jamais effacé par une réponse qui n'en a pas.
    /// </summary>
    /// <returns>Vrai si l'année du morceau a changé.</returns>
    public bool RecordMusicBrainz(int? year, DateTimeOffset now, string? country = null)
    {
        MusicBrainzCheckedAt = now;
        if (country is { Length: CountryLength })
            ArtistCountry = country;
        if (year is not { } found || found < OldestRecordingYear || found > now.Year || found >= ReleaseYear)
            return false;

        ReleaseYear = (short)found;
        UpdatedAt = now;
        return true;
    }

    /// <summary>Les genres de l'album, tels que Deezer vient de les donner (aucun si l'album n'en a pas) : remplace les précédents.</summary>
    public void RecordGenres(IEnumerable<Genre> genres, DateTimeOffset now)
    {
        var read = genres.DistinctBy(g => g.Id).ToList();
        GenresCheckedAt = now;
        // Deezer qui n'en donne toujours aucun laisse le genre saisi à la main ; sinon ses genres l'écrasent.
        if (read.Count == 0 && GenresManual)
            return;

        _genres.Clear();
        _genres.AddRange(read);
        GenresManual = false;
    }

    /// <summary>Les genres sont à lire chez Deezer : jamais lus, ou saisis à la main depuis plus de <paramref name="manualMaxAge"/>.</summary>
    public bool GenresNeedReading(DateTimeOffset now, TimeSpan manualMaxAge) =>
        GenresCheckedAt is null || (GenresManual && now - GenresCheckedAt.Value >= manualMaxAge);

    /// <summary>Ajoute ces thèmes au morceau sans toucher à ceux qu'il a déjà ; renvoie combien étaient nouveaux pour lui.</summary>
    public int AddThemes(IEnumerable<Theme> themes, DateTimeOffset now)
    {
        var added = 0;
        foreach (var theme in themes.DistinctBy(t => t.Id).Where(t => _themes.All(x => x.Id != t.Id)))
        {
            _themes.Add(theme);
            added++;
        }

        if (added > 0)
            UpdatedAt = now;

        return added;
    }

    /// <summary>Retire ce thème du morceau (il garde les autres) ; vrai s'il l'avait.</summary>
    public bool RemoveTheme(int themeId, DateTimeOffset now)
    {
        if (_themes.RemoveAll(t => t.Id == themeId) == 0)
            return false;

        UpdatedAt = now;
        return true;
    }

    /// <summary>Remplace les thèmes du morceau par ceux-ci (des thèmes de la liste de l'admin, chacun une fois) ; aucun : le morceau n'en a plus.</summary>
    public void SetThemes(IEnumerable<Theme> themes, DateTimeOffset now)
    {
        var wanted = themes.DistinctBy(t => t.Id).ToList();
        _themes.RemoveAll(t => wanted.All(w => w.Id != t.Id));
        _themes.AddRange(wanted.Where(w => _themes.All(t => t.Id != w.Id)));
        UpdatedAt = now;
    }

    /// <summary>
    /// Le genre saisi par l'admin : il remplace ceux du morceau. Sans genre (<c>null</c>), les genres saisis à la main sont retirés et ceux de
    /// Deezer seront relus ; des genres de Deezer ne sont jamais touchés par un champ vidé.
    /// </summary>
    public void SetManualGenre(Genre? genre, DateTimeOffset now)
    {
        if (genre is not null)
        {
            _genres.Clear();
            _genres.Add(genre);
            GenresManual = true;
            GenresCheckedAt = now;
        }
        else if (GenresManual)
        {
            _genres.Clear();
            GenresManual = false;
            GenresCheckedAt = null;
        }

        UpdatedAt = now;
    }

    /// <summary>
    /// Actualise un morceau sans extrait : remplace tout ce qui vient de Deezer (identifiant, noms, pochette,
    /// année, rang, extrait). Les noms de la source remplacée sont ceux que l'appelant passe : un morceau déjà utilisé garde les siens, la règle est dans l'endpoint (usage).
    /// </summary>
    public void ReplaceDeezerSource(TrackMetadata metadata, DateTimeOffset now)
    {
        Apply(metadata, now);
        UpdatedAt = now;
    }

    private void Apply(TrackMetadata metadata, DateTimeOffset now)
    {
        // L'année ci-dessous est à nouveau celle de Deezer : elle est à revérifier. Un autre morceau n'a plus le même code.
        MusicBrainzCheckedAt = null;
        if (metadata.DeezerTrackId != DeezerTrackId)
        {
            Isrc = null;
            ArtistCountry = null;
        }
        DeezerTrackId = metadata.DeezerTrackId;
        Artist = RequireText(metadata.Artist, nameof(metadata.Artist));
        Title = RequireText(metadata.Title, nameof(metadata.Title));
        CoverHash = metadata.CoverHash;
        ReleaseYear = metadata.ReleaseYear;
        SetPreviewStatus(metadata.Preview, now);
        PreviewCheckedAt = metadata.Preview == PreviewStatus.Unknown ? null : now;

        DeezerRank = metadata.Rank;
        RankUpdatedAt = metadata.Rank is null ? null : now;

        // Un morceau remplacé par un autre (actualisation) peut changer d'album : les genres de l'ancien ne valent plus.
        if (metadata.AlbumId != AlbumId)
        {
            AlbumId = metadata.AlbumId;
            GenresCheckedAt = null;
            GenresManual = false;
            _genres.Clear();
        }
    }

    private static string RequireText(string value, string name) =>
        string.IsNullOrWhiteSpace(value) ? throw new ArgumentException("Le texte ne peut pas être vide.", name) : value.Trim();
}
