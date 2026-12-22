namespace InSeconds.Api.Modules.Catalogue.Contracts;

/// <summary>Le lien entre un titre sans extrait et sa version jouable.</summary>
public enum SubstitutionKind
{
    /// <summary>Même ISRC : le même enregistrement, sous un autre identifiant Deezer.</summary>
    SameIsrc = 1,

    /// <summary>Version proche (même artiste, même titre, durée proche, sans « live » ou « remix » que l'original n'a pas) : jamais certaine.</summary>
    CloseVersion = 2,
}

/// <summary>D'où vient la demande de remplacement : la liste d'où le titre muet a été lu.</summary>
public enum SubstitutionOrigin
{
    DeezerPlaylist = 1,
    SpotifyPlaylist = 2,
    HandMade = 3,

    /// <summary>Le pool du catalogue (réservé au chantier B6 : le pool du Daily n'est jamais remplacé en silence).</summary>
    Catalogue = 4,
}

/// <summary>
/// Un remplacement actif : l'identifiant Deezer jouable à la place de l'original, et de quoi l'afficher. Jamais d'adresse d'extrait (signée, piège 14) :
/// l'extrait du remplaçant se demande frais, par son identifiant, comme tout autre. Jamais de pochette (piège 47).
/// </summary>
public sealed record SubstitutionInfo(
    long OriginalDeezerTrackId, long ReplacementDeezerTrackId, SubstitutionKind Kind, string ReplacementArtist, string ReplacementTitle, long? ReplacementAlbumId, int? ReplacementDurationSeconds);

public static class SubstitutionInfoExtensions
{
    /// <summary>
    /// Le remplaçant tel que le tirage le lit : titre affiché nettoyé, **pas de pochette** (le remplacement n'en garde aucune, piège 47), avec son marqueur. Le seul endroit
    /// qui construit un morceau de remplacement : Catalogue (listes lues) et Playlists (pools stockés) s'en servent.
    /// </summary>
    public static PlaylistTrack ToPlaylistTrack(this SubstitutionInfo info) =>
        new(info.ReplacementDeezerTrackId, info.ReplacementArtist, info.ReplacementTitle, TrackTitles.CleanDisplayTitle(info.ReplacementTitle), null,
            new TrackSubstitution(info.OriginalDeezerTrackId, info.Kind));
}

/// <summary>Où en est la recherche faite tout de suite : combien de titres restent à chercher (hors ceux déjà remplacés, refusés ou sans version connue), et si Deezer a coupé la recherche (quota, panne).</summary>
public sealed record SubstitutionProgress(int Left, bool Unavailable);

/// <summary>Un titre muet dont on cherche une version jouable. <paramref name="Isrc"/> : facultatif (Spotify n'en donne pas).</summary>
public sealed record SubstitutionRequest(long OriginalDeezerTrackId, string Artist, string Title, int? DurationSeconds = null, string? Isrc = null);

/// <summary>
/// Les remplacements d'extraits : la correspondance « identifiant d'origine, identifiant jouable » (<c>catalogue.deezer_substitutions</c>), neutre à
/// toute origine. Toujours actif : aucun interrupteur (le mode playlist est réservé au droit testeur).
/// </summary>
public interface ITrackSubstitutions
{
    /// <summary>
    /// Les remplacements actifs des identifiants demandés, par identifiant d'origine ; un identifiant sans remplacement est absent. Lecture : aucun appel
    /// à Deezer, aucun remplacement créé ni changé (seule la date de dernière lecture, qui protège de la purge des lignes dormantes, est tenue à jour).
    /// </summary>
    /// <summary>
    /// La même lecture qu'<see cref="ApplyAsync"/> **sans rien écrire** : elle ne touche pas la date de dernière lecture, donc ne retarde pas la purge des remplacements dormants.
    /// Pour un écran de consultation (l'admin), qui ne joue rien.
    /// </summary>
    Task<IReadOnlyDictionary<long, SubstitutionInfo>> PeekAsync(IReadOnlyCollection<long> originalDeezerTrackIds, CancellationToken ct);

    Task<IReadOnlyDictionary<long, SubstitutionInfo>> ApplyAsync(IReadOnlyCollection<long> originalDeezerTrackIds, CancellationToken ct);

    /// <summary>
    /// Met en file la recherche d'une version jouable pour ces titres, en arrière-plan (tous les titres, un message par lot de <c>MaxPerBackgroundRun</c>, un message à la
    /// fois). Un titre qui a déjà une ligne (remplacé, ou refusé) ou cherché sans succès depuis moins de 24 h n'est pas cherché de nouveau. Rend les titres qui restent
    /// vraiment à chercher.
    /// </summary>
    Task<IReadOnlyList<SubstitutionRequest>> QueueAsync(IReadOnlyCollection<SubstitutionRequest> requests, SubstitutionOrigin origin, CancellationToken ct);

    /// <summary>
    /// Cherche **maintenant** une version jouable pour ces titres, au plus <c>MaxInlinePerRead</c> à la fois (une playlist qui n'a pas assez de titres jouables pour un défi : l'écran attend et rappelle
    /// jusqu'à ce que plus rien ne reste). Un titre déjà remplacé, refusé ou sans version connue n'est pas cherché. Un Deezer qui ne répond pas ne change rien (piège 16) :
    /// la progression le dit, sans erreur.
    /// </summary>
    Task<SubstitutionProgress> ResolveNowAsync(IReadOnlyCollection<SubstitutionRequest> requests, SubstitutionOrigin origin, CancellationToken ct);

    /// <summary>
    /// Refuse le remplacement actif de ce titre : le couple reste gardé, refusé, et n'est jamais reproposé. Rend faux s'il n'y en avait pas.
    /// </summary>
    Task<bool> RejectAsync(long originalDeezerTrackId, CancellationToken ct);
}
