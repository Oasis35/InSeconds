namespace InSeconds.Api.Modules.Catalogue.Domain;

/// <summary>Le nom d'un morceau tel que Deezer le donne, pour reconnaître une autre version d'un morceau déjà connu.</summary>
public sealed record TrackName(string Artist, string Title);

/// <summary>Un candidat dont le clip reste à chercher : de quoi interroger YouTube (jamais journalisé, piège 36).</summary>
public sealed record ClipTarget(int CandidateId, string Artist, string Title, int? DurationSeconds);

/// <summary>Ce qu'une recherche de clip a trouvé : l'identifiant de la vidéo pour Found et Ambiguous, vide pour Missing.</summary>
public sealed record ClipResult(int CandidateId, ClipState State, string? VideoId);

/// <summary>Un clip déjà noté, à revérifier chez YouTube (toujours en ligne ?).</summary>
public sealed record ClipCheck(int CandidateId, string VideoId);

/// <summary>
/// Les écritures et les lectures préalables du sas « À valider » : les candidats à l'ajout au pool. Séparé de <see cref="ICatalogueStore"/> :
/// un candidat n'est jamais un morceau du pool, il n'y entre que par l'ajout.
/// </summary>
public interface ICandidateStore
{
    /// <summary>Ajoute le candidat et lui attribue tout de suite son identifiant.</summary>
    ValueTask AddCandidateAsync(Candidate candidate, CancellationToken ct);

    void RemoveCandidate(Candidate candidate);

    /// <summary>Le candidat, suivi pour être modifié.</summary>
    Task<Candidate?> FindCandidateAsync(int id, CancellationToken ct);

    /// <summary>Le candidat de ce morceau Deezer (écarté compris), lu sans suivi ; vide si le morceau n'est pas candidat.</summary>
    Task<Candidate?> FindByDeezerIdAsync(long deezerTrackId, CancellationToken ct);

    /// <summary>Parmi ces morceaux Deezer, ceux qui attendent au sas (candidats non écartés).</summary>
    Task<IReadOnlySet<long>> DeezerIdsInSasAsync(IReadOnlyCollection<long> deezerTrackIds, CancellationToken ct);

    /// <summary>Les candidats de ces identifiants, suivis (un identifiant inconnu est absent du résultat).</summary>
    Task<IReadOnlyList<Candidate>> FindCandidatesAsync(IReadOnlyCollection<int> ids, CancellationToken ct);

    /// <summary>Les identifiants des candidats pas encore lus chez Deezer (écartés exclus), dans l'ordre d'import.</summary>
    Task<IReadOnlyList<int>> ListPendingCandidateIdsAsync(CancellationToken ct);

    /// <summary>
    /// Les identifiants des candidats lus dont les fans de l'artiste ne sont pas connus (écartés exclus), dans l'ordre d'import : ce que « Relire les
    /// fans » remet à la lecture. Un candidat qui a déjà ses fans n'y figure pas.
    /// </summary>
    Task<IReadOnlyList<int>> ListMissingFansCandidateIdsAsync(CancellationToken ct);

    /// <summary>
    /// Les candidats de ces identifiants encore à lire, renvoyés **détachés** : la lecture appelle Deezer, rien ne doit rester suivi ni sous
    /// transaction pendant ce temps. « À lire » : pas encore lus chez Deezer, ou lus mais sans les fans de leur artiste (<see cref="Candidate.NeedsArtistFans"/>).
    /// </summary>
    Task<IReadOnlyList<Candidate>> ListCandidatesToReadAsync(IReadOnlyCollection<int> ids, CancellationToken ct);

    /// <summary>
    /// Enregistre tout de suite (sa propre requête, pas la transaction d'un handler) ce que Deezer a répondu pour ces candidats déjà passés par
    /// <see cref="Candidate.RecordRead"/> ou <see cref="Candidate.RecordNotFound"/>. Un candidat supprimé entre-temps est ignoré.
    /// </summary>
    Task SaveCandidateReadsAsync(IReadOnlyCollection<Candidate> candidates, CancellationToken ct);

    /// <summary>
    /// Enregistre tout de suite (sa propre requête) l'artiste et ses fans de ces candidats (<see cref="Candidate.ArtistId"/>, <see cref="Candidate.ArtistFans"/>),
    /// sans toucher au reste : un candidat écarté, ajouté ou supprimé entre-temps n'est jamais écrasé.
    /// </summary>
    Task SaveArtistFansAsync(IReadOnlyCollection<Candidate> candidates, CancellationToken ct);

    /// <summary>Les fans déjà lus de ces artistes (par identifiant Deezer d'artiste), pris sur les candidats qui les ont : un artiste n'est demandé qu'une fois à Deezer.</summary>
    Task<IReadOnlyDictionary<long, int>> FindKnownArtistFansAsync(IReadOnlyCollection<long> artistIds, CancellationToken ct);

    /// <summary>
    /// Parmi ces candidats, ceux à demander à MusicBrainz, renvoyés **détachés** : lus, pas écartés, jamais demandés ou demandés avant
    /// <paramref name="checkedBefore"/>.
    /// </summary>
    Task<IReadOnlyList<Candidate>> ListCandidatesForMusicBrainzAsync(IReadOnlyCollection<int> ids, DateTimeOffset checkedBefore, CancellationToken ct);

    /// <summary>Les identifiants de tous les candidats à demander à MusicBrainz (mêmes critères), au plus <paramref name="limit"/>, les jamais demandés d'abord.</summary>
    Task<IReadOnlyList<int>> ListMusicBrainzCandidateIdsAsync(DateTimeOffset checkedBefore, int limit, CancellationToken ct);

    /// <summary>Enregistre tout de suite (sa propre requête) le code ISRC et la réponse de MusicBrainz de ce candidat, sans toucher au reste.</summary>
    Task SaveCandidateMusicBrainzAsync(Candidate candidate, CancellationToken ct);

    /// <summary>Parmi ces identifiants Deezer, ceux qui sont déjà candidats (écartés compris : un morceau écarté n'est jamais reproposé).</summary>
    Task<IReadOnlySet<long>> DeezerIdsKnownAsync(IReadOnlyCollection<long> deezerTrackIds, CancellationToken ct);

    /// <summary>Les candidats à traiter : ni écartés ni introuvables chez Deezer (lus ou pas encore lus).</summary>
    Task<int> CountToTreatAsync(CancellationToken ct);

    /// <summary>Le nom des candidats lus (écartés compris), pour ne pas suggérer une autre version d'un morceau déjà vu.</summary>
    Task<IReadOnlyList<TrackName>> ListReadNamesAsync(CancellationToken ct);

    /// <summary>
    /// Enregistre tout de suite (sa propre requête, pas la transaction d'un handler) ces candidats neufs, et leur attribue leur identifiant. La
    /// tâche de suggestion appelle Deezer plusieurs secondes avant d'écrire : aucune transaction ne reste ouverte pendant ce temps.
    /// </summary>
    Task AddSuggestionsAsync(IReadOnlyCollection<Candidate> candidates, CancellationToken ct);

    /// <summary>
    /// Les candidats dont le clip est à chercher, au plus <paramref name="limit"/> : lus, ni écartés ni en cours d'ajout, sans identifiant ni état ;
    /// puis ceux restés <see cref="ClipState.Missing"/> (moins de 2 essais, vérifiés il y a 7 jours ou plus). Les neufs d'abord, puis les à retenter, chaque groupe par rang décroissant (sans rang à la fin).
    /// </summary>
    Task<IReadOnlyList<ClipTarget>> ListClipTargetsAsync(int limit, DateTimeOffset now, CancellationToken ct);

    /// <summary>Parmi ces candidats, ceux sans identifiant ni état (jamais cherchés), pour une recherche à la demande.</summary>
    Task<IReadOnlyList<ClipTarget>> FindClipTargetsAsync(IReadOnlyCollection<int> candidateIds, CancellationToken ct);

    /// <summary>
    /// Enregistre tout de suite (une requête par candidat) ce qu'une passe a trouvé : jamais sur un identifiant déjà posé (l'admin a pu en poser un
    /// entre-temps), un candidat supprimé est ignoré. Chaque résultat compte un essai de plus et date la vérification.
    /// </summary>
    Task SaveClipResultsAsync(IReadOnlyCollection<ClipResult> results, DateTimeOffset now, CancellationToken ct);

    /// <summary>Les clips notés (identifiant posé) pas vérifiés depuis <paramref name="olderThan"/>, à revérifier chez YouTube.</summary>
    Task<IReadOnlyList<ClipCheck>> ListClipsToCheckAsync(DateTimeOffset olderThan, CancellationToken ct);

    /// <summary>Tous les candidats qui ont un identifiant de clip posé (trouvé ou ambigu), dans l'ordre d'import : la liste des détails de l'admin.</summary>
    Task<IReadOnlyList<ClipCheck>> ListCandidateClipsAsync(CancellationToken ct);

    /// <summary>Note que ces clips viennent d'être vérifiés et sont toujours en ligne ; un candidat dont l'identifiant a changé depuis la lecture n'est pas touché.</summary>
    Task MarkClipsCheckedAsync(IReadOnlyCollection<ClipCheck> clips, DateTimeOffset now, CancellationToken ct);

    /// <summary>Efface l'identifiant et l'état de ces clips : ils ont disparu, le candidat sera cherché de nouveau (sauf si l'admin a posé une autre vidéo depuis la lecture).</summary>
    Task ClearGoneClipsAsync(IReadOnlyCollection<ClipCheck> clips, CancellationToken ct);

    /// <summary>Combien de candidats la liste de <see cref="ListClipTargetsAsync"/> rendrait, sans limite.</summary>
    Task<int> CountClipTargetsAsync(CancellationToken ct);
}
