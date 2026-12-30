using System.Net.Mail;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.Api.Infrastructure.Errors;
using InSeconds.Api.Modules.Gameplay.Contracts;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using InSeconds.Api.Infrastructure.Settings;

namespace InSeconds.Api.Modules.Playlists.Application;

/// <summary>
/// Réglages du mode playlists, relus à chaud depuis <c>infra.settings</c> (<c>Playlists:…</c>), sans ligne nécessaire en base. Une limite abaissée ne
/// supprime aucun défi : elle ne joue que sur les prochaines créations.
/// </summary>
public sealed class PlaylistsOptions
{
    public const string Section = "Playlists";

    public const int DefaultTracksPerChallenge = 5;
    public const int DefaultMaxChallengesPerPlayer = 100;
    public const int DefaultSmallPlaylistTracks = 15;
    public const int DefaultPurgeAfterDays = 90;
    public const int DefaultMaxPlaylistTracksRead = 1200;
    public const int DefaultRefreshOnOpenAfterSeconds = 45;
    public const int DefaultRefreshOnOpenMax = 5;
    public const int DefaultWarmOnOpenMax = 3;
    public const int DefaultRefreshQueueMax = 200;
    public const int DefaultRefreshSpacingMs = 150;
    public const int DefaultGroupChallengeDays = 2;
    public const int DefaultRefreshMaxIntervalSeconds = 3600;
    public const int DefaultSpotifyRefreshMinIntervalSeconds = 900;
    public const string DefaultReportEmail = "contact@inseconds.cc";

    /// <summary>Ouvre la création de défis à tous les comptes. Fermé (le défaut) : aux testeurs seulement. Le jeu par le lien est toujours ouvert.</summary>
    [HotSetting(Group = "playlists")]
    public bool OpenToAll { get; set; }

    /// <summary>Morceaux tirés par défi (de 1 à 10) ; une playlist doit en offrir au moins autant de jouables.</summary>
    [HotSetting(Group = "playlists", Min = 1, Max = 10, Effective = nameof(EffectiveTracksPerChallenge))]
    public int TracksPerChallenge { get; set; } = DefaultTracksPerChallenge;

    /// <summary>Défis qu'un compte peut avoir à la fois (de 1 à 500) : un garde-fou, aucun moyen de les supprimer (seule la purge en libère).</summary>
    [HotSetting(Group = "playlists", Min = 1, Max = 500, Effective = nameof(EffectiveMaxChallengesPerPlayer))]
    public int MaxChallengesPerPlayer { get; set; } = DefaultMaxChallengesPerPlayer;

    /// <summary>En dessous de ce nombre de morceaux jouables, une playlist est « petite » : le créateur est prévenu qu'il retrouvera vite les mêmes (de 0 à 100, 0 : jamais).</summary>
    [HotSetting(Group = "playlists", Min = 0, Max = 100, Effective = nameof(EffectiveSmallPlaylistTracks))]
    public int SmallPlaylistTracks { get; set; } = DefaultSmallPlaylistTracks;

    /// <summary>
    /// Jours sans partie après lesquels un défi est supprimé, avec ses parties (de 30 à 365) : sans retour, une valeur trop basse efface les défis de
    /// tous les joueurs à la purge de la nuit suivante, d'où le plancher.
    /// </summary>
    [HotSetting(Group = "playlists", Min = 30, Max = 365, Effective = nameof(EffectivePurgeAfterDays))]
    public int PurgeAfterDays { get; set; } = DefaultPurgeAfterDays;

    /// <summary>Morceaux lus chez Deezer dans une playlist, dans son ordre, par pages (de 10 à 1200, le plafond dur du client Deezer).</summary>
    [NotHotSetting("plafond technique du client Deezer, réglé en SQL")]
    public int MaxPlaylistTracksRead { get; set; } = DefaultMaxPlaylistTracksRead;

    /// <summary>
    /// Ouvrir « Tes playlists » (et chaque battement de l'écran, toutes les 60 s) ou tirer de nouveau relit en arrière-plan l'empreinte, la taille et l'accessibilité des
    /// playlists Deezer dont la dernière vérification date de plus de ce nombre de secondes (de 1 à 86400). Doit rester sous le battement du front (60 s) pour qu'un battement vérifie à chaque fois.
    /// </summary>
    [NotHotSetting("cadence des vérifications chez Deezer (quota partagé), réglée en SQL")]
    public int RefreshOnOpenAfterSeconds { get; set; } = DefaultRefreshOnOpenAfterSeconds;

    /// <summary>Playlists dont la lecture complète est aussi réchauffée à l'ouverture quand leur cache a expiré : les plus récemment jouées (de 0 à 10 ; 0 : aucune, seule la vérification légère part).</summary>
    [NotHotSetting("cadence des vérifications chez Deezer (quota partagé), réglée en SQL")]
    public int WarmOnOpenMax { get; set; } = DefaultWarmOnOpenMax;

    /// <summary>Playlists vérifiées au plus à chaque ouverture de la liste, les plus anciennes d'abord (de 1 à 20).</summary>
    [NotHotSetting("cadence des vérifications chez Deezer (quota partagé), réglée en SQL")]
    public int RefreshOnOpenMax { get; set; } = DefaultRefreshOnOpenMax;

    /// <summary>Vérifications en attente au plus dans toute l'API (de 10 à 2000) : au-delà, on n'en met plus en file, elles seront refaites à une prochaine ouverture.</summary>
    [NotHotSetting("cadence des vérifications chez Deezer (quota partagé), réglée en SQL")]
    public int RefreshQueueMax { get; set; } = DefaultRefreshQueueMax;

    /// <summary>Pause entre deux vérifications (de 50 à 2000 ms) : le quota de Deezer est partagé avec les autres tâches.</summary>
    [NotHotSetting("cadence des vérifications chez Deezer (quota partagé), réglée en SQL")]
    public int RefreshSpacingMs { get; set; } = DefaultRefreshSpacingMs;

    /// <summary>
    /// Durée d'un défi de groupe, en jours pleins après le jour d'ouverture (de 1 à 14) : il se termine à minuit UTC à la fin du dernier de ces jours. Ouvert le 16/12 à
    /// 14 h 32 avec 2 jours, il court jusqu'à la nuit du 18 au 19. Ne change pas les défis déjà ouverts.
    /// </summary>
    [HotSetting(Group = "playlists", Min = 1, Max = 14, Effective = nameof(EffectiveGroupChallengeDays))]
    public int GroupChallengeDays { get; set; } = DefaultGroupChallengeDays;

    /// <summary>
    /// Le plafond de la fraîcheur adaptative (de 60 à 86400 s) : une playlist inchangée est vérifiée à <see cref="RefreshOnOpenAfterSeconds"/>, puis 2 min, 10 min et ce plafond (1 h) ; un changement
    /// ou une longue absence la remet à la cadence de départ. Un plafond égal à la cadence de départ la rend constante.
    /// </summary>
    [NotHotSetting("cadence des vérifications chez Deezer (quota partagé), réglée en SQL")]
    public int RefreshMaxIntervalSeconds { get; set; } = DefaultRefreshMaxIntervalSeconds;

    /// <summary>Délai minimal entre deux lectures de la page Spotify d'une même playlist (de 60 à 86400 s) : Spotify n'est pas une API, ses pages ne se lisent pas à la cadence de Deezer.</summary>
    [NotHotSetting("budget des lectures de page chez Spotify, réglé en SQL")]
    public int SpotifyRefreshMinIntervalSeconds { get; set; } = DefaultSpotifyRefreshMinIntervalSeconds;

    /// <summary>
    /// L'adresse qui reçoit les signalements de problème des créateurs (« Signaler un problème ») : l'adresse et le message du joueur y partent. Une valeur qui n'est pas une
    /// adresse retombe sur le défaut.
    /// </summary>
    [NotHotSetting("adresse qui reçoit l'e-mail et le message d'un joueur, réglée en SQL")]
    public string ReportEmail { get; set; } = DefaultReportEmail;

    // Ce qui s'applique : une valeur hors bornes (écrite à la main en base) retombe sur le défaut, sans empêcher le jeu.
    public int EffectiveTracksPerChallenge => InRange(TracksPerChallenge, 1, 10, DefaultTracksPerChallenge);
    public int EffectiveMaxChallengesPerPlayer => InRange(MaxChallengesPerPlayer, 1, 500, DefaultMaxChallengesPerPlayer);
    public int EffectiveSmallPlaylistTracks => InRange(SmallPlaylistTracks, 0, 100, DefaultSmallPlaylistTracks);
    public int EffectivePurgeAfterDays => InRange(PurgeAfterDays, 30, 365, DefaultPurgeAfterDays);
    public int EffectiveMaxPlaylistTracksRead => InRange(MaxPlaylistTracksRead, 10, 1200, DefaultMaxPlaylistTracksRead);
    public int EffectiveRefreshOnOpenAfterSeconds => InRange(RefreshOnOpenAfterSeconds, 1, 86400, DefaultRefreshOnOpenAfterSeconds);
    public int EffectiveWarmOnOpenMax => InRange(WarmOnOpenMax, 0, 10, DefaultWarmOnOpenMax);
    public int EffectiveRefreshOnOpenMax => InRange(RefreshOnOpenMax, 1, 20, DefaultRefreshOnOpenMax);
    public int EffectiveRefreshQueueMax => InRange(RefreshQueueMax, 10, 2000, DefaultRefreshQueueMax);
    public int EffectiveRefreshSpacingMs => InRange(RefreshSpacingMs, 50, 2000, DefaultRefreshSpacingMs);
    public int EffectiveGroupChallengeDays => InRange(GroupChallengeDays, 1, 14, DefaultGroupChallengeDays);
    public int EffectiveRefreshMaxIntervalSeconds => InRange(RefreshMaxIntervalSeconds, 60, 86400, DefaultRefreshMaxIntervalSeconds);
    public int EffectiveSpotifyRefreshMinIntervalSeconds => InRange(SpotifyRefreshMinIntervalSeconds, 60, 86400, DefaultSpotifyRefreshMinIntervalSeconds);

    public string EffectiveReportEmail => MailAddress.TryCreate(ReportEmail, out var address) && address.Address == ReportEmail ? ReportEmail : DefaultReportEmail;

    private static int InRange(int value, int min, int max, int fallback) => value >= min && value <= max ? value : fallback;
}

/// <summary>
/// Les limites en vigueur, lues à chaque appel. Une valeur hors bornes (écrite à la main en base) retombe sur le défaut, sans empêcher le jeu.
/// </summary>
public sealed class PlaylistsRules(IOptionsMonitor<PlaylistsOptions> options, IRoundRules round)
{
    public bool OpenToAll => options.CurrentValue.OpenToAll;

    public int TracksPerChallenge => options.CurrentValue.EffectiveTracksPerChallenge;

    /// <summary>Le minimum de morceaux jouables d'une playlist : le nombre de morceaux d'un défi.</summary>
    public int MinPlayableTracks => TracksPerChallenge;

    public int MaxChallengesPerPlayer => options.CurrentValue.EffectiveMaxChallengesPerPlayer;

    public int SmallPlaylistTracks => options.CurrentValue.EffectiveSmallPlaylistTracks;

    public int PurgeAfterDays => options.CurrentValue.EffectivePurgeAfterDays;

    /// <summary>Combien de jours le journal des vérifications d'une playlist est gardé (valeur fixe : un journal d'audit, pas un réglage du jeu).</summary>
    public const int JournalRetentionDays = 180;

    /// <summary>Combien de jours une playlist supprimée par son dernier créateur reste visible de l'admin (ligne et journal), puis part avec la purge de nuit (valeur fixe, comme le journal).</summary>
    public const int DeletedRetentionDays = 180;

    public int MaxPlaylistTracksRead => options.CurrentValue.EffectiveMaxPlaylistTracksRead;

    /// <summary>Le délai après lequel une playlist est « à revérifier ».</summary>
    public TimeSpan RefreshAfter => TimeSpan.FromSeconds(options.CurrentValue.EffectiveRefreshOnOpenAfterSeconds);

    public int RefreshOnOpenMax => options.CurrentValue.EffectiveRefreshOnOpenMax;

    public int WarmOnOpenMax => options.CurrentValue.EffectiveWarmOnOpenMax;

    public int RefreshQueueMax => options.CurrentValue.EffectiveRefreshQueueMax;

    /// <summary>Où partent les signalements de problème.</summary>
    public string ReportEmail => options.CurrentValue.EffectiveReportEmail;

    public int GroupChallengeDays => options.CurrentValue.EffectiveGroupChallengeDays;

    public TimeSpan RefreshMaxInterval => TimeSpan.FromSeconds(options.CurrentValue.EffectiveRefreshMaxIntervalSeconds);

    public TimeSpan SpotifyRefreshMinInterval => TimeSpan.FromSeconds(options.CurrentValue.EffectiveSpotifyRefreshMinIntervalSeconds);

    public TimeSpan RefreshSpacing => TimeSpan.FromMilliseconds(options.CurrentValue.EffectiveRefreshSpacingMs);

    /// <summary>Les paliers d'écoute : ceux des règles de manche partagées, donc ceux du défi du jour (même réglage).</summary>
    public IReadOnlyList<decimal> AllowedDurations => round.AllowedDurations;

    public IReadOnlyList<DurationScore> DurationScores => round.DurationScores;

    /// <summary>Le barème des points : celui du défi du jour.</summary>
    public IScoringPolicy Scoring => round.Scoring;

    public bool IsAllowedDuration(decimal seconds) => RoundRuleChecks.IsAllowedDuration(round, seconds);

    /// <summary>Le score de la seconde tentative en pourcentage de la première (0 : pas de seconde tentative), comme au défi du jour.</summary>
    public int RetryScorePercent => round.RetryScorePercent;

    public bool RetryEnabled => round.RetryScorePercent > 0;

    /// <summary>Le stock d'indices d'un défi, comme au défi du jour.</summary>
    public int HintsPerChallenge => round.HintsPerChallenge;

    /// <summary>Les durées d'écoute qui ouvrent chaque niveau d'indice : le front nomme le bouton d'après la première.</summary>
    public IReadOnlyList<decimal> HintUnlockSeconds => round.HintUnlockSeconds;

    /// <summary>Le niveau d'indice que cette écoute (vue par le serveur) ouvre ; 0 si aucun.</summary>
    public int HintLevelAt(decimal listenedSeconds) => RoundRuleChecks.HintLevelAt(round.HintUnlockSeconds, listenedSeconds);
}

/// <summary>
/// La section « playlists » de la copie des données d'un joueur (RGPD) : les défis qu'il a créés. Une section vide (aucun défi) reste une section. Jamais
/// ce que les autres ont joué : le défi ne garde aucune partie.
/// </summary>
public sealed record PlaylistsDataExport(
    IReadOnlyList<PlaylistChallengeExport> Challenges, IReadOnlyList<PlaySessionExport> Sessions, IReadOnlyList<PlaylistAdditionExport> Additions,
    IReadOnlyList<PlaylistImportExport> Imports);

/// <summary>Un morceau que le joueur a ajouté à la main au pool d'une playlist Spotify : le morceau Deezer (artiste, titre) et la date.</summary>
public sealed record PlaylistAdditionExport(string Artist, string Title, DateTimeOffset AddedAt);

/// <summary>Une playlist en préparation (ou dont la préparation a échoué) : son nom, son lien et la date.</summary>
public sealed record PlaylistImportExport(string Title, string Link, DateTimeOffset CreatedAt);

/// <summary>Une partie jouée par le joueur : le défi (son lien), l'état, le score et le verdict de chaque morceau ; jamais le texte tapé.</summary>
public sealed record PlaySessionExport(
    string ChallengeCode, bool Completed, bool Abandoned, DateTimeOffset StartedAt, DateTimeOffset? EndedAt, int TotalScore, IReadOnlyList<PlayAnswerExport> Answers);

public sealed record PlayAnswerExport(
    int Position, bool ArtistCorrect, bool TitleCorrect, int Score, decimal ListenedSeconds, int HintLevel, DateTimeOffset AnsweredAt);

/// <param name="Code">Le lien du défi.</param>
/// <param name="PlaylistTitle">Le titre de la playlist Deezer d'où il vient, ou le nom que le créateur a donné à sa playlist faite à la main.</param>
/// <param name="OriginReference">Le lien public de la playlist Spotify d'où le défi a été tiré ; absent pour une playlist Deezer ou faite à la main.</param>
/// <param name="Tracks">Les morceaux tirés (artiste et titre), dans l'ordre.</param>
public sealed record PlaylistChallengeExport(
    string Code, string PlaylistTitle, string? OriginReference, DateTimeOffset CreatedAt, DateTimeOffset? LastPlayedAt, IReadOnlyList<PlaylistTrackExport> Tracks);

public sealed record PlaylistTrackExport(int Position, string Artist, string Title);

/// <summary>Codes d'erreur stables de l'API des défis sur playlist (le front les traduit : ne jamais en renommer un).</summary>
public static class PlaylistsErrorCodes
{
    /// <summary>Créer un défi est réservé aux comptes qui ont l'accès au mode (un invité n'en a jamais).</summary>
    public const string NotAllowed = "playlists.not_allowed";

    /// <summary>Le défi existe, mais il n'y a pas d'image à montrer dans l'aperçu de son lien (playlist sans image Deezer, titre masqué, Deezer en panne).</summary>
    public const string ShareImageUnavailable = "playlists.share_image_unavailable";

    /// <summary>Le texte collé n'est ni un identifiant ni un lien de playlist Deezer.</summary>
    public const string InvalidPlaylist = "playlists.invalid_playlist";

    /// <summary>Deezer ne connaît pas cette playlist, ou elle n'est pas publique : Deezer ne distingue pas les deux, nous non plus.</summary>
    public const string PlaylistNotFound = "playlists.playlist_not_found";

    /// <summary>La playlist a moins de morceaux jouables (avec un extrait) que le défi n'en tire.</summary>
    public const string NotEnoughTracks = "playlists.not_enough_tracks";

    /// <summary>La préparation demandée n'existe pas, ou n'est pas à ce joueur.</summary>
    public const string ImportNotFound = "playlists.import_not_found";

    /// <summary>Le joueur a déjà le nombre maximal de playlists en préparation.</summary>
    public const string TooManyImports = "playlists.too_many_imports";

    /// <summary>Le compte a déjà le nombre maximal de défis.</summary>
    public const string LimitReached = "playlists.limit_reached";

    /// <summary>Ce groupe n'existe pas, ou le joueur n'en est pas membre : on ne dit pas lequel (un groupe reste privé).</summary>
    public const string GroupNotFound = "playlists.group_not_found";

    /// <summary>Ce groupe a déjà un défi actif : un seul à la fois.</summary>
    public const string GroupChallengeActive = "playlists.group_challenge_active";

    /// <summary>Ce défi n'a pas été proposé à ce groupe.</summary>
    public const string GroupChallengeNotFound = "playlists.group_challenge_not_found";

    /// <summary>Le lien ne désigne aucun défi : mal écrit, supprimé ou jamais créé, on ne dit pas lequel (le code est un secret).</summary>
    public const string ChallengeNotFound = "playlists.challenge_not_found";

    /// <summary>Un morceau qui n'est pas dans le défi, ou une durée qui n'est pas un palier.</summary>
    public const string InvalidAnswer = "playlists.invalid_answer";

    /// <summary>La partie n'existe pas, ou est celle d'un autre joueur : on ne dit pas laquelle.</summary>
    public const string SessionNotFound = "playlists.session_not_found";

    /// <summary>Le joueur a déjà terminé ce défi (un nouveau lien, tiré de la même playlist, se rejoue).</summary>
    public const string AlreadyPlayed = "playlists.already_played";

    /// <summary>Ce morceau a déjà reçu sa réponse.</summary>
    public const string AlreadyAnswered = "playlists.already_answered";

    /// <summary>Piège 35 : le morceau en cours n'a pas reçu sa réponse, on ne passe pas à un autre.</summary>
    public const string TrackLockNotReleased = "playlists.track_lock_not_released";

    /// <summary>La durée annoncée est inférieure à celle que le serveur a vu écouter (piège 35).</summary>
    public const string ListenedBelowMinimum = "playlists.listened_duration_below_verified_minimum";

    /// <summary>Pas encore d'indice à cette durée d'écoute (piège 55).</summary>
    public const string HintLocked = "playlists.hint_locked";

    /// <summary>Tous les indices du défi sont pris (piège 55).</summary>
    public const string HintLimitReached = "playlists.hint_limit_reached";

    /// <summary>« Garder ma réponse » sans rien de trouvé à garder sur ce morceau.</summary>
    public const string NothingToKeep = "playlists.nothing_to_keep";

    /// <summary>Deezer n'a pas répondu : rien ne se conclut de la playlist, on peut réessayer (piège 16).</summary>
    public const string DeezerUnavailable = "playlists.deezer_unavailable";

    /// <summary>Spotify n'a pas répondu (ou sa page a changé) : rien ne se conclut de la playlist, on peut réessayer.</summary>
    public const string SpotifyUnavailable = "playlists.spotify_unavailable";

    /// <summary>Apple Music n'a pas répondu (ou sa page a changé) : rien ne se conclut de la playlist, on peut réessayer.</summary>
    public const string AppleMusicUnavailable = "playlists.apple_music_unavailable";

    /// <summary>L'interrupteur d'Apple Music (<c>Catalogue:AppleMusic:Enabled</c>) est fermé : aucune playlist de ce service ne s'ajoute.</summary>
    public const string AppleMusicClosed = "playlists.apple_music_closed";

    /// <summary>Le lien d'une playlist de la bibliothèque Apple Music du joueur, que lui seul peut ouvrir : il doit d'abord la partager.</summary>
    public const string AppleMusicLibraryLink = "playlists.apple_music_library_link";

    /// <summary>La liste n'est plus gardée et serait trop longue à refaire ici : elle doit repasser par la file (<c>POST /api/playlists/imports</c>).</summary>
    public const string PreparationNeeded = "playlists.preparation_needed";

    /// <summary>Le code qui dit que ce service ne répond pas (un par service : le front nomme le sien).</summary>
    public static string SourceUnavailable(PlaylistService service) => service switch
    {
        PlaylistService.Deezer => DeezerUnavailable,
        PlaylistService.Spotify => SpotifyUnavailable,
        PlaylistService.AppleMusic => AppleMusicUnavailable,
        _ => throw new ArgumentOutOfRangeException(nameof(service), service, "Ce service n'a pas encore son code."),
    };

    /// <summary>Retrouver un morceau à la main n'a de sens que pour un défi tiré d'une playlist convertie (Spotify, Apple Music).</summary>
    public const string NotASpotifyPlaylist = "playlists.not_a_spotify_playlist";

    /// <summary>Modifier la liste des morceaux n'a de sens que pour une playlist composée à la main.</summary>
    public const string NotAHandMadePlaylist = "playlists.not_a_hand_made_playlist";

    /// <summary>L'admin a relancé la vérification d'une playlist qui vient d'être vérifiée : il faut attendre un peu.</summary>
    public const string RefreshTooSoon = "playlists.refresh_too_soon";

    /// <summary>La file des vérifications est pleine : la relance de l'admin n'a pas été prise.</summary>
    public const string RefreshBusy = "playlists.refresh_busy";

    /// <summary>Deezer dit que ce morceau n'existe pas ou n'a pas d'extrait : il ne se joue pas.</summary>
    public const string TrackNotPlayable = "playlists.track_not_playable";

    /// <summary>Le créateur a ajouté autant de morceaux que Spotify en rend au plus.</summary>
    public const string AdditionsLimitReached = "playlists.additions_limit_reached";

    /// <summary>Le mail d'un signalement n'est pas parti (Brevo en panne ou trop lent) : rien n'est gardé, le joueur peut réessayer.</summary>
    public const string ReportFailed = "playlists.report_failed";

    /// <summary>L'admin veut effacer une playlist supprimée qui n'existe plus (déjà effacée) ou qui sert de nouveau à un défi.</summary>
    public const string DeletedPlaylistNotFound = "playlists.deleted_playlist_not_found";
}

/// <summary>Le titre d'une playlist tel qu'on le montre.</summary>
internal static class PlaylistTitles
{
    /// <summary>Un texte libre de la source, montré à qui a le lien : coupé à la longueur gardée, et remplacé s'il se fait passer pour le jeu (« Admin », « InSeconds »…).</summary>
    public static string Shown(string title, IReservedNames reservedNames)
    {
        var shown = title.Length > Challenge.PlaylistTitleLength ? title[..Challenge.PlaylistTitleLength] : title;
        return reservedNames.IsReserved(shown) ? Challenge.GenericTitle : shown;
    }
}

internal static class PlaylistsProblems
{
    public static ProblemDetails NotAllowed() =>
        ApiProblem.Of(StatusCodes.Status403Forbidden, PlaylistsErrorCodes.NotAllowed, "Créer un défi sur une playlist n'est pas encore ouvert à ce compte.");

    public static ProblemDetails InvalidPlaylist() =>
        ApiProblem.Of(StatusCodes.Status400BadRequest, PlaylistsErrorCodes.InvalidPlaylist, "Colle le lien d'une playlist Deezer.");

    public static ProblemDetails ImportNotFound() =>
        ApiProblem.Of(StatusCodes.Status404NotFound, PlaylistsErrorCodes.ImportNotFound, "Cette préparation n'existe plus.");

    public static ProblemDetails TooManyImports() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, PlaylistsErrorCodes.TooManyImports, "Des playlists sont déjà en préparation : attends qu'elles soient prêtes.");

    public static ProblemDetails PlaylistNotFound() =>
        ApiProblem.Of(StatusCodes.Status404NotFound, PlaylistsErrorCodes.PlaylistNotFound, "Playlist introuvable : vérifie qu'elle existe et qu'elle est publique.");

    public static ProblemDetails NotEnoughTracks(int minimum) =>
        ApiProblem.Of(StatusCodes.Status409Conflict, PlaylistsErrorCodes.NotEnoughTracks, $"Il faut au moins {minimum} morceaux jouables dans la playlist.");

    public static ProblemDetails LimitReached() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, PlaylistsErrorCodes.LimitReached, "Tu as déjà le nombre maximum de défis sur playlist.");

    public static ProblemDetails GroupNotFound() =>
        ApiProblem.Of(StatusCodes.Status404NotFound, PlaylistsErrorCodes.GroupNotFound, "Ce groupe n'existe pas ou tu n'en fais pas partie.");

    public static ProblemDetails GroupChallengeActive() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, PlaylistsErrorCodes.GroupChallengeActive, "Ce groupe a déjà un défi en cours.");

    public static ProblemDetails GroupChallengeNotFound() =>
        ApiProblem.Of(StatusCodes.Status404NotFound, PlaylistsErrorCodes.GroupChallengeNotFound, "Ce défi n'a pas été proposé à ce groupe.");

    public static ProblemDetails ChallengeNotFound() =>
        ApiProblem.Of(StatusCodes.Status404NotFound, PlaylistsErrorCodes.ChallengeNotFound, "Ce défi n'existe pas ou n'existe plus.");

    public static ProblemDetails ShareImageUnavailable() =>
        ApiProblem.Of(StatusCodes.Status404NotFound, PlaylistsErrorCodes.ShareImageUnavailable, "Pas d'image pour l'aperçu de ce défi.");

    public static ProblemDetails InvalidAnswer() =>
        ApiProblem.Of(StatusCodes.Status400BadRequest, PlaylistsErrorCodes.InvalidAnswer, "Ce morceau n'est pas dans le défi, ou cette durée n'est pas un palier.");

    public static ProblemDetails SessionNotFound() =>
        ApiProblem.Of(StatusCodes.Status404NotFound, PlaylistsErrorCodes.SessionNotFound, "Partie introuvable.");

    public static ProblemDetails AlreadyPlayed() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, PlaylistsErrorCodes.AlreadyPlayed, "Tu as déjà joué ce défi.");

    public static ProblemDetails AlreadyAnswered() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, PlaylistsErrorCodes.AlreadyAnswered, "Ce morceau a déjà reçu sa réponse.");

    public static ProblemDetails TrackLockNotReleased() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, PlaylistsErrorCodes.TrackLockNotReleased, "Le morceau en cours n'a pas encore reçu sa réponse.");

    public static ProblemDetails ListenedBelowMinimum() =>
        ApiProblem.Of(StatusCodes.Status400BadRequest, PlaylistsErrorCodes.ListenedBelowMinimum, "La durée annoncée est inférieure à la durée réellement écoutée sur ce morceau.");

    public static ProblemDetails HintLocked() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, PlaylistsErrorCodes.HintLocked, "Pas encore d'indice à cette durée d'écoute.");

    public static ProblemDetails NothingToKeep() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, PlaylistsErrorCodes.NothingToKeep, "Rien à garder sur ce morceau : répondre normalement.");

    public static ProblemDetails HintLimitReached() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, PlaylistsErrorCodes.HintLimitReached, "Tous les indices de ce défi sont pris.");

    /// <summary>Pourquoi on ne peut pas agir sur ce morceau maintenant, ou rien si c'est le morceau en cours.</summary>
    public static ProblemDetails? ForTurn(TrackTurn turn) => turn switch
    {
        TrackTurn.Current => null,
        TrackTurn.AlreadyAnswered => AlreadyAnswered(),
        TrackTurn.NotYet => TrackLockNotReleased(),
        _ => InvalidAnswer(),
    };

    public static ProblemDetails DeezerUnavailable() =>
        ApiProblem.Of(StatusCodes.Status503ServiceUnavailable, PlaylistsErrorCodes.DeezerUnavailable, "Deezer ne répond pas pour le moment. Réessaie dans un instant.");

    public static ProblemDetails RefreshTooSoon() =>
        ApiProblem.Of(StatusCodes.Status429TooManyRequests, PlaylistsErrorCodes.RefreshTooSoon, "Cette playlist vient d'être vérifiée, réessaie dans quelques minutes.");

    public static ProblemDetails RefreshBusy() =>
        ApiProblem.Of(StatusCodes.Status503ServiceUnavailable, PlaylistsErrorCodes.RefreshBusy, "La file de vérification est pleine, réessaie dans un instant.");

    public static ProblemDetails NotASpotifyPlaylist() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, PlaylistsErrorCodes.NotASpotifyPlaylist, "Seul un défi tiré d'une playlist Spotify ou Apple Music a des morceaux à retrouver.");

    public static ProblemDetails NotAHandMadePlaylist() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, PlaylistsErrorCodes.NotAHandMadePlaylist, "Seule une playlist composée à la main a une liste de morceaux à modifier.");

    public static ProblemDetails TrackNotPlayable() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, PlaylistsErrorCodes.TrackNotPlayable, "Ce morceau n'est pas jouable (introuvable ou sans extrait chez Deezer).");

    public static ProblemDetails AdditionsLimitReached() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, PlaylistsErrorCodes.AdditionsLimitReached, "Tu as déjà ajouté le maximum de morceaux à cette playlist.");

    public static ProblemDetails DeletedPlaylistNotFound() =>
        ApiProblem.Of(StatusCodes.Status404NotFound, PlaylistsErrorCodes.DeletedPlaylistNotFound, "Cette playlist supprimée n'existe plus ou sert de nouveau à un défi.");

    public static ProblemDetails ReportFailed() =>
        ApiProblem.Of(StatusCodes.Status503ServiceUnavailable, PlaylistsErrorCodes.ReportFailed, "Ton message n'est pas parti. Réessaie dans un instant.");

    /// <summary>L'interrupteur du service est fermé.</summary>
    public static ProblemDetails SourceClosed(PlaylistService service) => service switch
    {
        PlaylistService.AppleMusic => ApiProblem.Of(StatusCodes.Status409Conflict, PlaylistsErrorCodes.AppleMusicClosed, "Les playlists Apple Music ne sont pas ouvertes pour le moment."),
        _ => throw new ArgumentOutOfRangeException(nameof(service), service, "Ce service n'a pas d'interrupteur."),
    };

    /// <summary>Le lien d'une playlist que son propriétaire seul peut ouvrir.</summary>
    public static ProblemDetails PrivateLink(PlaylistService service) => service switch
    {
        PlaylistService.AppleMusic => ApiProblem.Of(
            StatusCodes.Status400BadRequest, PlaylistsErrorCodes.AppleMusicLibraryLink, "Ce lien est celui de ta bibliothèque. Partage la playlist depuis Apple Music et colle le lien obtenu."),
        _ => throw new ArgumentOutOfRangeException(nameof(service), service, "Ce service n'a pas de lien privé."),
    };

    public static ProblemDetails PreparationNeeded() =>
        ApiProblem.Of(StatusCodes.Status409Conflict, PlaylistsErrorCodes.PreparationNeeded, "Cette playlist doit d'abord être préparée.");

    /// <summary>Ce qu'une lecture qui n'a pas donné de playlist répond, ou rien si elle en a donné une (ou n'a pas eu lieu).</summary>
    public static ProblemDetails? ForReading(PlaylistReading? reading) => reading switch
    {
        null or PlaylistReading.Found => null,
        PlaylistReading.NotAPlaylist => InvalidPlaylist(),
        PlaylistReading.NotFound => PlaylistNotFound(),
        PlaylistReading.Unavailable => DeezerUnavailable(),
        PlaylistReading.SourceUnavailable down => SourceUnavailable(down.Service),
        PlaylistReading.SourceClosed closed => SourceClosed(closed.Service),
        PlaylistReading.PrivateLink link => PrivateLink(link.Service),
        PlaylistReading.PreparationNeeded => PreparationNeeded(),
    };

    /// <summary>Le service d'une playlist à convertir n'a pas répondu, ou une autre conversion tient la place trop longtemps.</summary>
    public static ProblemDetails SourceUnavailable(PlaylistService service) =>
        ApiProblem.Of(StatusCodes.Status503ServiceUnavailable, PlaylistsErrorCodes.SourceUnavailable(service), $"{PlaylistKind.ServiceNameOf(PlaylistKind.Of(service))} ne répond pas pour le moment. Réessaie dans un instant.");
}

/// <summary>
/// Journaux du module : des identifiants seulement. Jamais le texte collé, le titre de la playlist, le message d'un signalement ni le code du défi (c'est un secret qui
/// donne l'accès, piège 36).
/// </summary>
internal static partial class PlaylistsLog
{
    [LoggerMessage(EventId = 1900, Level = LogLevel.Information, Message = "Défi playlist {ChallengeId} créé par {PlayerId}")]
    public static partial void ChallengeCreated(ILogger logger, int challengeId, Guid playerId);

    [LoggerMessage(EventId = 1901, Level = LogLevel.Information, Message = "{Count} défis playlist purgés (sans partie depuis {Days} jours)")]
    public static partial void ChallengesPurged(ILogger logger, int count, int days);

    [LoggerMessage(EventId = 1902, Level = LogLevel.Debug, Message = "Playlist vérifiée chez Deezer (changée : {Changed})")]
    public static partial void SourceChecked(ILogger logger, bool changed);

    [LoggerMessage(EventId = 1903, Level = LogLevel.Information, Message = "Playlist Deezer disparue (introuvable ou privée)")]
    public static partial void SourceGone(ILogger logger);

    [LoggerMessage(EventId = 1904, Level = LogLevel.Debug, Message = "Deezer n'a pas répondu à la vérification d'une playlist : rien ne change")]
    public static partial void SourceUnavailable(ILogger logger);

    [LoggerMessage(EventId = 1905, Level = LogLevel.Information, Message = "{Count} défis de groupe marqués clos (date de fin passée)")]
    public static partial void GroupChallengesClosed(ILogger logger, int count);

    [LoggerMessage(EventId = 1908, Level = LogLevel.Warning, Message = "Préparation d'une playlist en échec ({ErrorType})")]
    public static partial void ImportFailed(ILogger logger, string errorType);

    [LoggerMessage(EventId = 1906, Level = LogLevel.Information, Message = "Signalement envoyé par mail pour le défi playlist {ChallengeId}")]
    public static partial void ReportSent(ILogger logger, int challengeId);

    [LoggerMessage(EventId = 1907, Level = LogLevel.Warning, Message = "Signalement non envoyé pour le défi playlist {ChallengeId} ({ErrorType})")]
    public static partial void ReportFailed(ILogger logger, int challengeId, string errorType);
}
