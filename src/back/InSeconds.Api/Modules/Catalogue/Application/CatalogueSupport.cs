using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Infrastructure.Errors;
using InSeconds.Api.Modules.Catalogue.Domain;
using InSeconds.Deezer;
using Microsoft.AspNetCore.Mvc;
using Wolverine;
using InSeconds.Api.Infrastructure.Settings;

namespace InSeconds.Api.Modules.Catalogue.Application;

/// <summary>Codes d'erreur du module Catalogue. Ne jamais renommer un code publié.</summary>
public static class CatalogueErrorCodes
{
    public const string TrackInUse = "catalogue.track_in_use";
    public const string TrackInCurrentChallenge = "catalogue.track_in_today_challenge";
    public const string DuplicateDeezerId = "catalogue.duplicate_deezer_id";
    public const string ConcurrentAdd = "catalogue.concurrent_add";
    public const string NotFoundOnDeezer = "catalogue.not_found_on_deezer";
    public const string DeezerUnavailable = "catalogue.deezer_unavailable";
    public const string ThemeNotFound = "catalogue.theme_not_found";
    public const string ThemeNameTaken = "catalogue.theme_name_taken";
    public const string ThemeInUse = "catalogue.theme_in_use";
    public const string CandidateNotFound = "catalogue.candidate_not_found";
    public const string SubstitutionNotFound = "catalogue.substitution_not_found";
    public const string SubstitutionNotActive = "catalogue.substitution_not_active";
    public const string SubstitutionPlaylistNotFound = "catalogue.substitution_playlist_not_found";
    public const string SubstitutionOriginalTaken = "catalogue.substitution_original_taken";
    public const string SubstitutionReplacementUnplayable = "catalogue.substitution_replacement_unplayable";
    public const string CandidatePreviewMissing = "catalogue.candidate_preview_missing";
    public const string PlaylistInvalid = "catalogue.playlist_invalid";
    public const string PlaylistNotFound = "catalogue.playlist_not_found";
    public const string PlaylistAlreadyFollowed = "catalogue.playlist_already_followed";
    public const string TooManyPlaylists = "catalogue.too_many_playlists";
    public const string NotContributor = "catalogue.not_contributor";
    public const string VoteCapReached = "catalogue.vote_cap_reached";
    public const string InvalidCandidateSort = "catalogue.invalid_candidate_sort";
    public const string YoutubeInvalidLink = "catalogue.youtube_invalid_link";
    public const string YoutubeVideoNotFound = "catalogue.youtube_video_not_found";
    public const string YoutubeUnavailable = "catalogue.youtube_unavailable";
    public const string YoutubeQuotaExceeded = "catalogue.youtube_quota_exceeded";
    public const string YoutubeNotConfigured = "catalogue.youtube_not_configured";
}

internal static class CatalogueProblems
{
    public static ProblemDetails TrackNotFound() =>
        ApiProblem.Of(StatusCodes.Status404NotFound, ErrorCodes.NotFound, "Morceau introuvable.");

    public static ProblemDetails NotContributor() =>
        ApiProblem.Of(StatusCodes.Status403Forbidden, CatalogueErrorCodes.NotContributor, "Cette action est réservée aux contributeurs.");

    public static ProblemDetails ThemeNotFound() =>
        ApiProblem.Of(StatusCodes.Status404NotFound, CatalogueErrorCodes.ThemeNotFound, "Thème introuvable.");

    public static ProblemDetails SubstitutionNotFound() =>
        ApiProblem.Of(StatusCodes.Status404NotFound, CatalogueErrorCodes.SubstitutionNotFound, "Remplacement introuvable.");

    /// <summary>Le filtre par playlist de la revue des remplacements vise une playlist qu'aucun mode ne connaît (supprimée, ou lien périmé).</summary>
    public static ProblemDetails SubstitutionPlaylistNotFound() =>
        ApiProblem.Of(StatusCodes.Status404NotFound, CatalogueErrorCodes.SubstitutionPlaylistNotFound, "Playlist introuvable.");

    /// <summary>Confirmer ou refuser un remplacement déjà refusé : rien à faire, l'écran se relit.</summary>
    public static ProblemDetails SubstitutionNotActive() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, CatalogueErrorCodes.SubstitutionNotActive, "Ce remplacement est déjà refusé.");

    /// <summary>Rétablir un refus alors que le titre a déjà un autre remplacement actif.</summary>
    public static ProblemDetails SubstitutionOriginalTaken() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, CatalogueErrorCodes.SubstitutionOriginalTaken, "Ce titre a déjà un autre remplacement : refuse-le d'abord.");

    /// <summary>Le remplaçant choisi n'a pas d'extrait chez Deezer (ou c'est le titre muet lui-même).</summary>
    public static ProblemDetails SubstitutionReplacementUnplayable() =>
        ApiProblem.Of(StatusCodes.Status422UnprocessableEntity, CatalogueErrorCodes.SubstitutionReplacementUnplayable, "Cette version n'a pas d'extrait chez Deezer : choisis-en une autre.");

    public static ProblemDetails CandidateNotFound() =>
        ApiProblem.Of(StatusCodes.Status404NotFound, CatalogueErrorCodes.CandidateNotFound, "Candidat introuvable.");

    /// <summary>Le morceau est lu mais Deezer n'a pas d'extrait : rien à écouter, 422 (la demande est bien formée).</summary>
    public static ProblemDetails CandidatePreviewMissing() =>
        ApiProblem.Of(StatusCodes.Status422UnprocessableEntity, CatalogueErrorCodes.CandidatePreviewMissing, "Deezer n'a pas d'extrait pour ce morceau.");

    public static ProblemDetails ThemeNameTaken() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, CatalogueErrorCodes.ThemeNameTaken, "Un thème porte déjà ce nom.");

    public static ProblemDetails ThemeInUse() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, CatalogueErrorCodes.ThemeInUse, "Des morceaux ont ce thème : retire-le d'abord de chacun.");

    public static ProblemDetails TrackInUse(string action) =>
        ApiProblem.Of(StatusCodes.Status409Conflict, CatalogueErrorCodes.TrackInUse, $"Ce morceau est utilisé dans un défi et ne peut pas être {action}.");

    public static ProblemDetails TrackInCurrentChallenge() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, CatalogueErrorCodes.TrackInCurrentChallenge, "Ce morceau est dans un défi en cours : réessaie une fois ce défi terminé.");

    public static ProblemDetails ConcurrentAdd() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, CatalogueErrorCodes.ConcurrentAdd, "Un autre ajout écrit les mêmes genres : réessaie.");

    public static ProblemDetails DuplicateDeezerId() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, CatalogueErrorCodes.DuplicateDeezerId, "Un morceau du pool a déjà cet identifiant Deezer.");

    /// <summary>Un identifiant que Deezer ne connaît pas : 422 (la requête est bien formée, son contenu inexploitable).</summary>
    public static ProblemDetails NotFoundOnDeezer() =>
        ApiProblem.Of(StatusCodes.Status422UnprocessableEntity, CatalogueErrorCodes.NotFoundOnDeezer, "Ce morceau est introuvable chez Deezer.");

    public static ProblemDetails PlaylistInvalid() =>
        ApiProblem.Of(StatusCodes.Status400BadRequest, CatalogueErrorCodes.PlaylistInvalid, "Colle un lien de playlist Deezer ou son identifiant.");

    public static ProblemDetails PlaylistNotFound() =>
        ApiProblem.Of(StatusCodes.Status422UnprocessableEntity, CatalogueErrorCodes.PlaylistNotFound, "Cette playlist est introuvable chez Deezer.");

    public static ProblemDetails PlaylistAlreadyFollowed() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, CatalogueErrorCodes.PlaylistAlreadyFollowed, "Cette playlist est déjà suivie.");

    public static ProblemDetails TooManyPlaylists() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, CatalogueErrorCodes.TooManyPlaylists, $"Au plus {FollowedPlaylist.MaxFollowed} playlists suivies : retires-en une d'abord.");

    public static ProblemDetails VoteCapReached() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, CatalogueErrorCodes.VoteCapReached, "Le plafond de morceaux au vote est atteint : retires-en un d'abord.");

    public static ProblemDetails InvalidCandidateSort() =>
        ApiProblem.Of(StatusCodes.Status400BadRequest, CatalogueErrorCodes.InvalidCandidateSort, "Le tri doit être default, rank, fans, rate ou added.");

    public static ProblemDetails YoutubeInvalidLink() =>
        ApiProblem.Of(StatusCodes.Status400BadRequest, CatalogueErrorCodes.YoutubeInvalidLink, "Colle un lien de vidéo YouTube ou son identifiant.");

    public static ProblemDetails YoutubeVideoNotFound() =>
        ApiProblem.Of(StatusCodes.Status422UnprocessableEntity, CatalogueErrorCodes.YoutubeVideoNotFound, "Cette vidéo est introuvable chez YouTube.");

    public static ProblemDetails YoutubeUnavailable() =>
        ApiProblem.Of(StatusCodes.Status503ServiceUnavailable, CatalogueErrorCodes.YoutubeUnavailable, "YouTube est momentanément indisponible, réessaie.");

    public static ProblemDetails YoutubeQuotaExceeded() =>
        ApiProblem.Of(StatusCodes.Status503ServiceUnavailable, CatalogueErrorCodes.YoutubeQuotaExceeded, "Le quota quotidien de YouTube est atteint, réessaie demain.");

    public static ProblemDetails YoutubeNotConfigured() =>
        ApiProblem.Of(StatusCodes.Status503ServiceUnavailable, CatalogueErrorCodes.YoutubeNotConfigured, "YouTube n'est pas configuré (interrupteur fermé ou clé absente).");

    public static ProblemDetails DeezerUnavailable() =>
        ApiProblem.Of(StatusCodes.Status503ServiceUnavailable, CatalogueErrorCodes.DeezerUnavailable, "Deezer est momentanément indisponible, réessaie.");
}

/// <summary>Réglages du module, relus à chaud depuis <c>infra.settings</c>.</summary>
public sealed class CatalogueOptions
{
    public const string Section = "Catalogue";

    /// <summary>Format Deezer : la pochette se reconstruit depuis le hash stocké (<c>cover_hash</c>).</summary>
    [NotHotSetting("adresse des pochettes Deezer : réglée en SQL, jamais à l'écran")]
    public string CoverUrlTemplate { get; set; } = "https://cdn-images.dzcdn.net/images/cover/{hash}/250x250-000000-80-0-0.jpg";

    public string? CoverUrl(string? coverHash) =>
        string.IsNullOrEmpty(coverHash) ? null : CoverUrlTemplate.Replace("{hash}", coverHash, StringComparison.Ordinal);
}

/// <summary>
/// Cadence du contrôle des extraits : Deezer limite à ~50 requêtes / 5 s, des lots de 10 espacés de 1,5 s font
/// ~33 requêtes / 5 s au plus. Réglable pour que les tests n'attendent pas.
/// </summary>
public sealed class RefreshOptions
{
    public const string Section = "Catalogue:Refresh";

    [HotSetting(Group = "refresh", Min = 1, Max = 100, Effective = nameof(EffectiveBatchSize))]
    public int BatchSize { get; set; } = 10;

    // 0,5 s à l'écran : sans pause, un lot de 100 morceaux épuiserait le budget Deezer (les tests et le SQL peuvent descendre à 0).
    [HotSetting(Group = "refresh", Min = 0.5, Max = 60)]
    public TimeSpan BatchDelay { get; set; } = TimeSpan.FromSeconds(1.5);

    /// <summary>Ce qui s'applique : un lot d'au moins un morceau.</summary>
    public int EffectiveBatchSize => Math.Max(1, BatchSize);
}

/// <summary>Un morceau, dans les réponses qui suivent son ajout, son renommage ou son actualisation.</summary>
/// <param name="PreviewStatus"><c>unknown</c>, <c>available</c> ou <c>missing</c>.</param>
public sealed record TrackSummary(
    int Id, long DeezerTrackId, string Artist, string Title, string? CoverUrl, int? ReleaseYear, int? Rank, string PreviewStatus, bool IsDisabled, IReadOnlyList<string>? AltTitles = null);

/// <summary>Une ligne du pool admin : le morceau et ce que chaque mode de jeu en a fait.</summary>
/// <param name="PreviewStatus"><c>unknown</c>, <c>available</c> ou <c>missing</c>.</param>
/// <param name="PreviewMissingSince">Depuis quand l'extrait est manquant (<see cref="Track.PreviewMissingSince"/>) ; vide s'il ne l'est pas.</param>
/// <param name="IsUsed">Un mode au moins l'a joué (ou le déclare utilisé) : pas de suppression (409 <c>catalogue.track_in_use</c>), actualisation avec noms gardés.</param>
/// <param name="Usages">Un élément par mode qui a quelque chose à dire du morceau, dans l'ordre d'enregistrement des modes.</param>
/// <param name="Genres">Les genres de l'album du morceau (noms), vides tant qu'ils ne sont pas lus ou si l'album n'en a pas.</param>
/// <param name="ThemeIds">Les thèmes de la liste de l'admin associés au morceau (plusieurs possibles), vides : aucun.</param>
/// <param name="Feedback">L'avis des joueurs après l'avoir entendu (<see cref="ITrackFeedback"/>), vide : personne n'a voté.</param>
/// <param name="Heard">Ce qu'il donne dans les modes qui mesurent sa difficulté (<see cref="ITrackDifficulty"/>), vide : personne ne l'y a entendu.</param>
public sealed record TrackListItem(
    int Id, long DeezerTrackId, string Artist, string Title, string? CoverUrl, int? ReleaseYear, int? Rank,
    string PreviewStatus, DateTimeOffset? PreviewCheckedAt, DateTimeOffset? PreviewMissingSince, bool IsDisabled, bool IsUsed, IReadOnlyList<TrackModeUsage> Usages,
    IReadOnlyList<string> Genres, IReadOnlyList<int>? ThemeIds = null, IReadOnlyList<string>? AltTitles = null,
    TrackFeedback? Feedback = null, TrackTotals? Heard = null);

/// <summary>L'usage d'un morceau par un mode.</summary>
/// <param name="Mode">Nom stable du mode (<c>daily</c>).</param>
/// <param name="InCurrentChallenge">Morceau d'un défi en cours (celui du jour pour le Daily) : non désactivable avant la fin du défi, le renommer est permis (avertissement côté front).</param>
/// <param name="AnswerCount">Réponses données sur ce morceau dans ce mode.</param>
/// <param name="FoundCount">Parmi elles, celles qui ont trouvé l'artiste ou le titre.</param>
public sealed record TrackModeUsage(
    string Mode, int UsageCount, DateOnly? LastUsedDate, DateOnly? UnlockDate, bool InCurrentChallenge, int AnswerCount, int FoundCount);

internal static class TrackMapping
{
    public static string Name(PreviewStatus status) => status switch
    {
        PreviewStatus.Available => "available",
        PreviewStatus.Missing => "missing",
        _ => "unknown",
    };

    public static TrackSummary ToSummary(Track track, CatalogueOptions options) => new(
        track.Id, track.DeezerTrackId, track.Artist, track.Title, options.CoverUrl(track.CoverHash),
        track.ReleaseYear, track.DeezerRank, Name(track.PreviewStatus), track.IsDisabled, track.AltTitles);

    /// <summary>L'état de l'extrait et l'identité d'un morceau lus chez Deezer, tels que le pool les garde.</summary>
    public static TrackMetadata ToMetadata(DeezerTrack track) => new(
        track.DeezerTrackId, track.Artist, track.Title, track.CoverHash, ToYear(track.ReleaseYear), track.Rank,
        string.IsNullOrEmpty(track.PreviewUrl) ? PreviewStatus.Missing : PreviewStatus.Available, track.AlbumId, track.ArtistId, track.DurationSeconds, track.Isrc);

    /// <summary>
    /// Les genres de l'album lu à l'ajout ou à l'actualisation d'un morceau. Album supprimé chez Deezer : sans genre, et inutile de le
    /// redemander. Album non lu ou Deezer indisponible : rien ne change, le contrôle nocturne rattrape.
    /// </summary>
    public static async Task RecordAlbumGenresAsync(Track track, AlbumLookup? album, ICatalogueStore store, DateTimeOffset now, CancellationToken ct) =>
        ApplyAlbumGenres(track, album, await EnsureAlbumGenresAsync([album], store, ct), now);

    /// <summary>Les genres de ces albums, retrouvés ou créés d'un coup (un genre neuf partagé par deux morceaux n'est créé qu'une fois), par identifiant.</summary>
    public static async Task<IReadOnlyDictionary<long, Genre>> EnsureAlbumGenresAsync(
        IEnumerable<AlbumLookup?> albums, ICatalogueStore store, CancellationToken ct) =>
        (await store.EnsureGenresAsync(
            [.. albums.OfType<AlbumLookup.Found>().SelectMany(f => f.Genres.Select(g => new GenreRef(g.Id, g.Name)))], ct)).ToDictionary(g => g.Id);

    /// <summary>Note sur le morceau les genres de son album (voir <see cref="RecordAlbumGenresAsync"/> pour les cas sans genre).</summary>
    public static void ApplyAlbumGenres(Track track, AlbumLookup? album, IReadOnlyDictionary<long, Genre> genres, DateTimeOffset now)
    {
        switch (album)
        {
            case AlbumLookup.Found found:
                track.RecordGenres([.. found.Genres.Select(g => genres[g.Id])], now);
                break;
            case AlbumLookup.NotFound:
                track.RecordGenres([], now);
                break;
        }
    }

    /// <summary>Un morceau neuf du pool, avec ses genres : la même création pour l'ajout à la main et pour l'ajout d'un candidat.</summary>
    public static Track NewTrack(TrackMetadata metadata, AlbumLookup? album, IReadOnlyDictionary<long, Genre> genres, DateTimeOffset now)
    {
        var track = Track.Create(metadata, now);
        ApplyAlbumGenres(track, album, genres, now);
        return track;
    }

    /// <summary>
    /// La forme d'onde se calcule plus tard, hors de la requête (téléchargement de l'extrait) : un message durable, différé, qui prend tous les
    /// morceaux ajoutés entre-temps. Jamais pour un morceau sans extrait.
    /// </summary>
    public static void ScheduleWaveform(OutgoingMessages messages, WaveformOptions options, bool trackHasPreview)
    {
        if (options.ComputeOnAdd && trackHasPreview)
            messages.Delay(new ComputeWaveforms(), TimeSpan.FromMinutes(options.EffectiveDelayMinutes));
    }

    // La colonne est un smallint : une année absurde est ignorée plutôt que de faire échouer l'ajout.
    private static short? ToYear(int? year) => year is >= 1 and <= short.MaxValue ? (short)year.Value : null;
}

/// <summary>Lectures du module Catalogue, en projections directes.</summary>
public interface ICatalogueQueries
{
    /// <summary>Tous les morceaux du pool, par artiste puis titre.</summary>
    Task<IReadOnlyList<TrackRow>> ListTracksAsync(CancellationToken ct);

    /// <summary>Les thèmes de l'admin, par nom, chacun avec le nombre de morceaux qui l'ont.</summary>
    Task<IReadOnlyList<ThemeItem>> ListThemesAsync(CancellationToken ct);

    /// <summary>Tous les morceaux du pool (désactivés compris) avec de quoi les reconnaître sous un autre identifiant.</summary>
    Task<IReadOnlyList<TrackIdentity>> ListPoolIdentitiesAsync(CancellationToken ct);

    /// <summary>Les candidats du sas lus et non écartés, avec de quoi les reconnaître sous un autre identifiant.</summary>
    Task<IReadOnlyList<TrackIdentity>> ListSasIdentitiesAsync(CancellationToken ct);

    /// <summary>Les candidats du sas (écartés compris), dans l'ordre d'import, chacun avec son état : déjà au pool ou non.</summary>
    Task<IReadOnlyList<CandidateItem>> ListCandidatesAsync(CancellationToken ct);

    /// <summary>Les voix données sur les candidats du sas, les plus anciennes d'abord : qui a voté quoi, pour l'admin seulement.</summary>
    Task<IReadOnlyList<CandidateBallot>> ListCandidateBallotsAsync(CancellationToken ct);

    /// <summary>Les candidats lus, pas écartés, dont les fans de l'artiste ne sont pas connus : le décompte de la tuile « Fans des artistes » (même règle que <see cref="ICandidateStore.ListMissingFansCandidateIdsAsync"/>).</summary>
    Task<int> CountCandidatesWithoutFansAsync(CancellationToken ct);

    /// <summary>Tous les morceaux du pool (désactivés compris : ils ont été joués) avec leur artiste : de quoi retrouver ceux d'un artiste pour son taux « Trouvé ».</summary>
    Task<IReadOnlyList<PoolTrackArtist>> ListPoolTrackArtistsAsync(CancellationToken ct);

    /// <summary>Les morceaux actifs sans extrait chez Deezer, et ceux qui ont un extrait mais pas encore de forme d'onde.</summary>
    Task<CatalogueHealthResponse> GetHealthAsync(CancellationToken ct);

    /// <summary>Les morceaux actifs (non désactivés) du pool qui ont une année, groupés par année de sortie : la jauge d'équilibre de l'écran « Sources ».</summary>
    Task<IReadOnlyList<YearCount>> ListPoolYearCountsAsync(CancellationToken ct);

    /// <summary>Pour chacun de ces morceaux Deezer proposés par des contributeurs : le nombre de propositions et le premier proposant. Un morceau jamais proposé n'y figure pas.</summary>
    Task<IReadOnlyDictionary<long, ProposalSummary>> SummarizeProposalsAsync(IReadOnlyCollection<long> deezerTrackIds, CancellationToken ct);

    /// <summary>Les propositions d'un contributeur : le décompte par issue, et les plus récentes (au plus <paramref name="limit"/>).</summary>
    Task<ContributorHistory> GetContributorHistoryAsync(Guid playerId, int limit, CancellationToken ct);

    /// <summary>Où en est la vérification des années par MusicBrainz, pool et sas.</summary>
    Task<MusicBrainzCoverage> GetMusicBrainzCoverageAsync(CancellationToken ct);

    /// <summary>Les propositions faites depuis cet instant (tous contributeurs).</summary>
    Task<int> CountProposalsSinceAsync(DateTimeOffset since, CancellationToken ct);

    /// <summary>
    /// Les candidats que ce joueur peut voir au vote : soumis au vote, lus, avec un extrait, ni écartés, ni en cours d'ajout, ni déjà au pool, dans
    /// l'ordre de soumission. Chacun porte la voix du joueur, jamais un total.
    /// </summary>
    Task<IReadOnlyList<VoteItem>> ListVotableAsync(Guid playerId, CancellationToken ct);

    /// <summary>Combien de candidats votables ce joueur n'a pas encore votés (la pastille « À voter »).</summary>
    Task<int> CountToVoteAsync(Guid playerId, CancellationToken ct);

    /// <summary>Les candidats soumis au vote en ce moment (pour le plafond).</summary>
    Task<int> CountOpenVotesAsync(CancellationToken ct);
}

/// <summary>Un candidat au vote, tel que le contributeur le voit : jamais de pochette (piège 47), jamais de total de voix.</summary>
/// <param name="MyChoice"><c>yes</c>, <c>no</c> ou <c>unknown</c> ; vide si le joueur n'a pas encore voté.</param>
public sealed record VoteItem(int CandidateId, string Artist, string Title, int? ReleaseYear, string? MyChoice);

/// <summary>Les propositions d'un même morceau : leur nombre, et le contributeur qui l'a proposé en premier.</summary>
public sealed record ProposalSummary(int Count, Guid FirstPlayerId);

/// <summary>Une proposition d'un contributeur, telle que sa fiche la montre.</summary>
/// <param name="Outcome"><c>pending</c>, <c>added</c> ou <c>dismissed</c>.</param>
public sealed record ProposalHistoryItem(long DeezerTrackId, string Artist, string Title, DateTimeOffset ProposedAt, string Outcome, DateTimeOffset? DecidedAt);

/// <summary>L'historique d'un contributeur : le décompte de toutes ses propositions, et les plus récentes.</summary>
public sealed record ContributorHistory(int Pending, int Added, int Dismissed, IReadOnlyList<ProposalHistoryItem> Recent, int Voted, IReadOnlyList<VoteHistoryItem> RecentVotes);

public sealed record YearCount(int Year, int Count);

/// <summary>Un vote donné par un contributeur, tel que sa fiche le montre.</summary>
/// <param name="Choice"><c>yes</c>, <c>no</c> ou <c>unknown</c> (il ne connaît pas).</param>
/// <param name="Outcome"><c>pending</c>, <c>added</c> ou <c>dismissed</c> : ce que l'admin a fait du morceau.</param>
public sealed record VoteHistoryItem(long DeezerTrackId, string Artist, string Title, string Choice, DateTimeOffset VotedAt, string Outcome, DateTimeOffset? DecidedAt);

/// <summary>Un candidat du sas, tel que l'écran de l'admin le montre.</summary>
/// <param name="Priority">« A », « B » ou « C » si l'import en donnait une, vide sinon.</param>
/// <param name="Status"><c>pending</c> (pas encore lu chez Deezer), <c>ready</c> ou <c>not_found</c>.</param>
/// <param name="PreviewStatus"><c>unknown</c>, <c>available</c> ou <c>missing</c> (seulement une fois lu).</param>
/// <param name="InCatalogue">Un morceau du pool a déjà cet identifiant Deezer (ajouté depuis par un autre chemin).</param>
/// <param name="IsAdding">L'ajout au pool est demandé et pas encore fait.</param>
/// <param name="Source">D'où vient le candidat : <c>manual</c>, <c>suggestion</c> (tâche Deezer) ou <c>contributor</c>.</param>
/// <param name="ProposalCount">Combien de contributeurs l'ont proposé (0 pour un candidat d'une autre origine, ou si tous les comptes ont été effacés).</param>
/// <param name="ProposedBy">Le pseudo du premier contributeur qui l'a proposé ; vide si son compte a été effacé ou s'il n'a pas été proposé.</param>
/// <param name="InVote">Soumis au vote des contributeurs en ce moment.</param>
/// <param name="VotesYes">Les voix « oui » (aussi pour un candidat retiré du vote : ses voix sont gardées). Ne sortent que vers l'admin.</param>
/// <param name="VotesNo">Les voix « non ».</param>
/// <param name="VotesUnknown">Les voix « ne connaît pas ».</param>
/// <param name="Voters">Qui a voté quoi, pour un morceau au vote ; vide : pas au vote, ou personne n'a voté.</param>
/// <param name="VoteResultReady">Le total des voix atteint le minimum réglé (<c>Catalogue:Votes:MinVotes</c>) : le résultat est assez solide pour être montré.</param>
/// <param name="ArtistFans">Les fans de l'artiste chez Deezer ; vide : pas encore lus, ou Deezer n'a pas répondu (jamais zéro faute de réponse).</param>
/// <param name="PlaylistCount">Dans combien de playlists suivies la tâche de suggestion l'a trouvé ; vide pour un morceau manuel ou d'un contributeur.</param>
/// <param name="ArtistFoundPercent">Le taux « Trouvé » (en %) des morceaux de l'artiste déjà au pool ; vide sous <see cref="ArtistRate.MinAnswers"/> réponses ou sans morceau de lui au pool.</param>
/// <param name="ArtistAnswerCount">Les réponses cumulées derrière ce taux (0 sans morceau de l'artiste au pool).</param>
/// <param name="ArtistPoolTrackCount">Les morceaux de l'artiste déjà au pool.</param>
/// <param name="AddedAt">Quand le candidat est entré dans le sas.</param>
/// <param name="YoutubeVideoId">L'identifiant de la vidéo du clip YouTube ; vide : pas de clip.</param>
/// <param name="YoutubeState"><c>found</c>, <c>ambiguous</c>, <c>missing</c> ou <c>cleared</c> ; vide : jamais cherché.</param>
public sealed record CandidateItem(
    int Id, long DeezerTrackId, string? Priority, string Status, string? Artist, string? Title, int? ReleaseYear, int? Rank, string PreviewStatus,
    bool InCatalogue, bool IsDismissed, bool IsAdding, string Source, int ProposalCount = 0, string? ProposedBy = null, bool InVote = false,
    int VotesYes = 0, int VotesNo = 0, int VotesUnknown = 0, bool VoteResultReady = false, int? ArtistFans = null, int? PlaylistCount = null,
    int? ArtistFoundPercent = null, int ArtistAnswerCount = 0, int ArtistPoolTrackCount = 0, DateTimeOffset? AddedAt = null,
    string? YoutubeVideoId = null, string? YoutubeState = null, CandidateRecording? MusicBrainz = null, CandidateVoters? Voters = null,
    SimilarTrack? Similar = null);

/// <summary>Une voix sur un candidat du sas.</summary>
public sealed record CandidateBallot(int CandidateId, Guid PlayerId, VoteChoice Choice);

/// <summary>Les pseudos des votants d'un candidat, par réponse, dans l'ordre des voix. Ne sortent que vers l'admin.</summary>
public sealed record CandidateVoters(IReadOnlyList<string> Yes, IReadOnlyList<string> No, IReadOnlyList<string> Unknown);

/// <summary>La fiche MusicBrainz d'un candidat.</summary>
/// <param name="RecordingId">L'identifiant de l'enregistrement, pour ouvrir sa fiche sur musicbrainz.org.</param>
/// <param name="Year">L'année de première sortie ; vide : MusicBrainz ne la donne pas.</param>
/// <param name="Country">Le pays de l'artiste (ISO 3166-1, deux lettres) ; vide : inconnu.</param>
/// <param name="IsCover">L'enregistrement est une reprise.</param>
/// <param name="IsLive">L'enregistrement est un live.</param>
public sealed record CandidateRecording(string RecordingId, int? Year, string? Country, bool IsCover, bool IsLive);

/// <summary>Un morceau du pool et son artiste, pour retrouver les morceaux d'un même artiste.</summary>
public sealed record PoolTrackArtist(int TrackId, string Artist);

/// <summary>Un thème de la liste de l'admin.</summary>
/// <param name="TrackCount">Les morceaux du pool qui ont ce thème (désactivés compris) ; la suppression n'est permise qu'à zéro.</param>
/// <param name="Icon">Le nom de l'icône du thème (Lucide), vide : aucune.</param>
public sealed record ThemeItem(int Id, string Name, int TrackCount, string? Icon = null);

/// <summary>Un morceau tel que la base le lit, avant d'y joindre son usage.</summary>
public sealed record TrackRow(
    int Id, long DeezerTrackId, string Artist, string Title, string? CoverHash, short? ReleaseYear, int? DeezerRank,
    PreviewStatus PreviewStatus, DateTimeOffset? PreviewCheckedAt, DateTimeOffset? PreviewMissingSince, bool IsDisabled, IReadOnlyList<string> Genres,
    IReadOnlyList<int>? ThemeIds = null,
    IReadOnlyList<string>? AltTitles = null);

/// <summary>
/// Le calcul de la forme des extraits (<c>InSeconds.Waveform</c>), réglé comme le reste à chaud (<c>infra.settings</c>).
/// </summary>
public sealed class WaveformOptions
{
    public const string Section = "Catalogue:Waveform";

    /// <summary>
    /// Calculer les formes après l'ajout d'un morceau (message différé de <see cref="DelayMinutes"/>). <c>false</c> au staging : même IP que la prod,
    /// même quota Deezer (piège 16), et la copie de la prod apporte déjà les formes.
    /// </summary>
    [HotSetting(Group = "waveform")]
    public bool ComputeOnAdd { get; set; } = true;

    /// <summary>
    /// Attente après le dernier ajout avant de calculer : plusieurs ajouts d'affilée donnent un seul passage, qui prend tous les morceaux sans forme.
    /// </summary>
    [HotSetting(Group = "waveform", Min = 1, Max = 1440, Effective = nameof(EffectiveDelayMinutes))]
    public int DelayMinutes { get; set; } = 15;

    /// <summary>Ce qui s'applique : au moins une minute.</summary>
    public int EffectiveDelayMinutes => Math.Max(1, DelayMinutes);
}

/// <summary>Journal du module. EventId 12xx, plages dans src/back/CLAUDE.md.</summary>
internal static partial class CatalogueLog
{
    // Remplacements d'extraits : des identifiants et le type, jamais un artiste ni un titre (piège 36).
    [LoggerMessage(EventId = 1246, Level = LogLevel.Information, Message = "Remplacements d'extraits : {Count} titre(s) mis en file (origine {Origin})")]
    public static partial void SubstitutionsQueued(ILogger logger, int count, string origin);

    [LoggerMessage(EventId = 1247, Level = LogLevel.Information, Message = "Remplacement d'extrait : {OriginalId} remplacé par {ReplacementId} (type {Kind}, origine {Origin})")]
    public static partial void SubstitutionAdded(ILogger logger, long originalId, long replacementId, string kind, string origin);

    [LoggerMessage(EventId = 1248, Level = LogLevel.Warning, Message = "Remplacements d'extraits : Deezer n'a pas répondu, la recherche s'arrête ({Resolved} trouvé(s), {None} sans version, {Left} laissé(s) pour plus tard)")]
    public static partial void SubstitutionsUnavailable(ILogger logger, int resolved, int none, int left);

    [LoggerMessage(EventId = 1249, Level = LogLevel.Information, Message = "Remplacements d'extraits : {Purged} remplacement(s) dormant(s) purgé(s)")]
    public static partial void SubstitutionsPurged(ILogger logger, int purged);

    [LoggerMessage(EventId = 1250, Level = LogLevel.Information, Message = "Index des suggestions purgé : {Expired} ligne(s) trop anciennes, {Overflow} au-delà du plafond")]
    public static partial void SuggestionIndexPurged(ILogger logger, int expired, int overflow);

    // Jamais l'exception entière (une erreur SQL peut citer une valeur) ni un texte saisi (piège 36) : le nom de l'opération et le type de l'erreur.
    [LoggerMessage(EventId = 1251, Level = LogLevel.Warning, Message = "Index des suggestions indisponible ({Operation}, {ErrorType}), la recherche continue sans lui")]
    public static partial void SuggestionIndexUnavailable(ILogger logger, string operation, string errorType);

    [LoggerMessage(EventId = 1256, Level = LogLevel.Information, Message = "Candidats demandés à MusicBrainz : {Asked}, {Found} fiche(s) trouvée(s).")]
    public static partial void CandidateRecordingsRead(ILogger logger, int asked, int found);

    [LoggerMessage(EventId = 1254, Level = LogLevel.Information, Message = "Année du morceau {TrackId} corrigée par MusicBrainz : {PreviousYear} devient {NewYear}.")]
    public static partial void YearCorrected(ILogger logger, int trackId, short? previousYear, short? newYear);

    [LoggerMessage(EventId = 1255, Level = LogLevel.Information, Message = "Morceaux demandés à MusicBrainz : {Asked}, {Corrected} années corrigées, {Unanswered} sans réponse.")]
    public static partial void MusicBrainzCompleted(ILogger logger, int asked, int corrected, int unanswered);

    [LoggerMessage(EventId = 1257, Level = LogLevel.Warning, Message = "Recherche des versions jouables finie, mais les compteurs de la playlist n'ont pas été mis à jour")]
    public static partial void SearchListenerFailed(ILogger logger, Exception exception);

    [LoggerMessage(EventId = 1200, Level = LogLevel.Information,
        Message = "Contrôle des previews : aucun morceau à vérifier.")]
    public static partial void NothingToRefresh(ILogger logger);

    [LoggerMessage(EventId = 1202, Level = LogLevel.Information,
        Message = "Genres des albums : {Albums} album(s) lu(s), {Failed} échec(s) Deezer (rattrapés à la prochaine exécution).")]
    public static partial void GenresRefreshed(ILogger logger, int albums, int failed);

    // Un morceau que Deezer n'a pas renseigné pendant le contrôle (quota, service occupé, panne) : son état est conservé. Seulement des
    // identifiants, jamais le titre ni l'adresse de l'extrait (signée, piège 14). Au plus 50 lignes par passage.
    [LoggerMessage(EventId = 1258, Level = LogLevel.Warning,
        Message = "Contrôle des previews : Deezer n'a pas répondu pour le morceau {TrackId} (identifiant Deezer {DeezerTrackId}), état conservé.")]
    public static partial void PreviewCheckUnanswered(ILogger logger, int trackId, long deezerTrackId);

    [LoggerMessage(EventId = 1201, Level = LogLevel.Information,
        Message = "Contrôle des previews terminé : {CheckedCount} morceaux vérifiés, {Updated} état(s) de preview changé(s), {Failed} échec(s) Deezer (états conservés).")]
    public static partial void RefreshCompleted(ILogger logger, int checkedCount, int updated, int failed);

    // Jamais le titre ni l'adresse de l'extrait (signée, piège 14) : l'identifiant du morceau suffit.
    [LoggerMessage(EventId = 1203, Level = LogLevel.Warning,
        Message = "Morceau {TrackId} envoyé sans forme d'onde : le navigateur la calcule lui-même (ajout récent, calcul en échec ou remplissage pas encore fait).")]
    public static partial void TrackWithoutWaveform(ILogger logger, int trackId);

    [LoggerMessage(EventId = 1204, Level = LogLevel.Information,
        Message = "Formes d'onde : {Computed} calculée(s), {Failed} en échec, {Unavailable} sans extrait lisible, en {ElapsedMs} ms.")]
    public static partial void WaveformsComputed(ILogger logger, int computed, int failed, int unavailable, long elapsedMs);

    [LoggerMessage(EventId = 1205, Level = LogLevel.Warning,
        Message = "Forme d'onde du morceau {TrackId} non calculée : {Reason}.")]
    public static partial void WaveformFailed(ILogger logger, int trackId, string reason);

    [LoggerMessage(EventId = 1206, Level = LogLevel.Information,
        Message = "Formes d'onde reportées de {DelayMinutes} min : {Reason}.")]
    public static partial void WaveformsDeferred(ILogger logger, int delayMinutes, string reason);

    [LoggerMessage(EventId = 1207, Level = LogLevel.Warning,
        Message = "Formes d'onde du contrôle nocturne sautées : le calcul d'un ajout n'a pas fini en {WaitMinutes} min.")]
    public static partial void WaveformsSkippedBusy(ILogger logger, int waitMinutes);

    [LoggerMessage(EventId = 1208, Level = LogLevel.Information,
        Message = "Candidats lus chez Deezer : {Read} lu(s), {NotFound} introuvable(s), {Unavailable} à relire (Deezer n'a pas répondu).")]
    public static partial void CandidatesRead(ILogger logger, int read, int notFound, int unavailable);

    [LoggerMessage(EventId = 1209, Level = LogLevel.Information,
        Message = "Candidats ajoutés au pool : {Added} ajouté(s), {Gone} retiré(s) du sas sans ajout (déjà au pool).")]
    public static partial void CandidatesAdded(ILogger logger, int added, int gone);

    // Jamais le nom d'un artiste ni son identifiant : des compteurs seulement.
    [LoggerMessage(EventId = 1237, Level = LogLevel.Information,
        Message = "Fans des artistes des candidats : {Read} artiste(s) lu(s) chez Deezer, {Reused} repris d'un autre candidat, {NotFound} introuvable(s), {Unavailable} à relire (Deezer n'a pas répondu).")]
    public static partial void ArtistFansRead(ILogger logger, int read, int reused, int notFound, int unavailable);

    [LoggerMessage(EventId = 1238, Level = LogLevel.Information,
        Message = "Relire les fans : {Queued} candidat(s) mis en file.")]
    public static partial void ArtistFansRereadQueued(ILogger logger, int queued);

    [LoggerMessage(EventId = 1231, Level = LogLevel.Information,
        Message = "Suggestions : interrupteur fermé, rien n'est lu.")]
    public static partial void SuggestionsDisabled(ILogger logger);

    [LoggerMessage(EventId = 1232, Level = LogLevel.Information,
        Message = "Suggestions : le sas contient déjà {MaxToTreat} candidat(s) à traiter ou plus, rien n'est lu.")]
    public static partial void SuggestionsSasFull(ILogger logger, int maxToTreat);

    [LoggerMessage(EventId = 1233, Level = LogLevel.Information,
        Message = "Suggestions : {ListsRead} liste(s) lue(s), {ListsFailed} sans réponse, {Seen} morceau(x) vu(s), {Added} déposé(s) dans le sas, {Known} déjà connu(s).")]
    public static partial void SuggestionsRun(ILogger logger, int listsRead, int listsFailed, int seen, int added, int known);

    // Jamais le nom ni l'identifiant du joueur : le motif suffit pour régler le plafond ou le filtre.
    [LoggerMessage(EventId = 1234, Level = LogLevel.Information,
        Message = "Proposition d'un contributeur enregistrée ({Kind}).")]
    public static partial void ProposalRecorded(ILogger logger, string kind);

    [LoggerMessage(EventId = 1235, Level = LogLevel.Information,
        Message = "Proposition d'un contributeur ignorée sans le dire ({Reason}).")]
    public static partial void ProposalIgnored(ILogger logger, string reason);

    // Jamais l'identifiant du joueur ni le morceau : seulement si la voix est neuve ou change d'avis.
    [LoggerMessage(EventId = 1236, Level = LogLevel.Information,
        Message = "Voix d'un contributeur enregistrée ({Kind}).")]
    public static partial void VoteRecorded(ILogger logger, string kind);

    // Jamais l'artiste, le titre, la clé d'API ni une adresse : des compteurs et un motif seulement. Le niveau est celui de l'appelant : Debug quand
    // l'interrupteur de la recherche automatique est fermé (le défaut : chaque candidat lu passerait ici), Information sinon.
    [LoggerMessage(EventId = 1239, Message = "Recherche des clips : rien n'est cherché ({Reason}).")]
    public static partial void FindClipsSkipped(ILogger logger, LogLevel level, string reason);

    [LoggerMessage(EventId = 1243, Level = LogLevel.Information,
        Message = "Recherche des clips : {Searched} recherche(s), {Found} trouvé(s), {Ambiguous} ambigu(s), {Missing} introuvable(s), {Skipped} sans réponse de YouTube, quota épuisé : {QuotaExhausted}.")]
    public static partial void FindClipsRun(ILogger logger, int searched, int found, int ambiguous, int missing, int skipped, bool quotaExhausted);

    [LoggerMessage(EventId = 1244, Level = LogLevel.Information,
        Message = "Vérification des clips : rien n'est vérifié ({Reason}).")]
    public static partial void CheckClipsSkipped(ILogger logger, string reason);

    // Des compteurs seulement : jamais un identifiant de vidéo.
    [LoggerMessage(EventId = 1245, Level = LogLevel.Information,
        Message = "Vérification des clips : {Checked} vérifié(s), {StillThere} toujours en ligne, {Gone} disparu(s), quota épuisé : {QuotaExhausted}, YouTube indisponible : {Unavailable}.")]
    public static partial void CheckClipsRun(ILogger logger, int @checked, int stillThere, int gone, bool quotaExhausted, bool unavailable);
}
