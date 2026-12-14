using InSeconds.Api.Modules.Gameplay.Contracts;

namespace InSeconds.Api.Modules.Playlists.Domain;

/// <summary>État d'une partie (colonne <c>status</c>) : une partie de défi playlist ne s'expire pas, le défi n'a pas de jour ; elle ne se termine que par sa dernière réponse ou par « Abandonner ».</summary>
public enum PlayStatus : short
{
    /// <summary>En cours : le joueur peut la reprendre.</summary>
    Pending = 0,

    /// <summary>Tous les morceaux du défi ont reçu une réponse.</summary>
    Completed = 1,

    /// <summary>Le joueur a cliqué sur « Abandonner » : la partie est close avec le score des morceaux répondus, et ne se reprend plus.</summary>
    Abandoned = 2,
}

/// <summary>Pourquoi une action sur un morceau est refusée (piège 35, comme au défi du jour).</summary>
public enum PlayTurn
{
    /// <summary>C'est le morceau en cours : l'action est permise.</summary>
    Current,

    /// <summary>Ce morceau a déjà reçu sa réponse.</summary>
    AlreadyAnswered,

    /// <summary>Le morceau en cours n'a pas encore reçu sa réponse : on ne passe pas à un autre.</summary>
    NotYet,

    /// <summary>Ce morceau n'existe pas dans le défi.</summary>
    Unknown,
}

/// <summary>
/// La partie d'un joueur sur un défi playlist : une seule par joueur et par défi (un nouveau lien, tiré de la même playlist, est un nouveau défi). Mêmes
/// règles que la partie du défi du jour (<c>DailySession</c>), qui vivent dans <see cref="RoundRuleChecks"/> pour ne pas dériver : le morceau en cours est
/// toujours le premier sans réponse, le serveur garde le plancher d'écoute (piège 35), une seule seconde tentative (piège 51), un stock d'indices pour tout
/// le défi (piège 55). Rien ne compte hors du défi : ni série, ni classement, ni points de groupe.
/// </summary>
public sealed class PlaySession
{
    private readonly List<PlayAnswer> _answers = [];

    private PlaySession()
    {
    }

    /// <summary>Attribué dès l'ajout (séquence) : la réponse de démarrage le porte avant l'enregistrement.</summary>
    public int Id { get; private set; }

    public Guid PlayerId { get; private set; }

    public int ChallengeId { get; private set; }

    public PlayStatus Status { get; private set; }

    public DateTimeOffset StartedAt { get; private set; }

    public DateTimeOffset? EndedAt { get; private set; }

    public int TotalScore { get; private set; }

    public decimal TotalListenedSeconds { get; private set; }

    /// <summary>Le morceau sur lequel porte <see cref="CurrentListenedSeconds"/> (le verrou), vide tant que le joueur n'a rien écouté dessus.</summary>
    public short? CurrentPosition { get; private set; }

    /// <summary>Le plancher d'écoute du morceau verrouillé : ce que le serveur a vu (jamais ce que le client annonce).</summary>
    public decimal? CurrentListenedSeconds { get; private set; }

    /// <summary>Les réponses fausses déjà données sur le morceau verrouillé (0 ou 1) : après une réponse incomplète, une seule seconde tentative, définitive.</summary>
    public short CurrentFailedAttempts { get; private set; }

    /// <summary>Ce que la tentative ratée avait de juste : l'artiste (piège 51 : dit au joueur, jamais la bonne réponse).</summary>
    public bool CurrentArtistFound { get; private set; }

    /// <summary>Ce que la tentative ratée avait de juste : le titre.</summary>
    public bool CurrentTitleFound { get; private set; }

    /// <summary>Le niveau de l'indice pris sur le morceau verrouillé (0 : aucun), figé à la prise ; jamais envoyé par le client.</summary>
    public short CurrentHintLevel { get; private set; }

    /// <summary>La partie n'est plus à jouer : terminée par sa dernière réponse, ou abandonnée.</summary>
    public bool IsOver => Status != PlayStatus.Pending;

    public IReadOnlyList<PlayAnswer> Answers => _answers;

    public int AnsweredCount => _answers.Count;

    /// <summary>La partie en cours est close par le clic « Abandonner » : les réponses données et leur score restent, le verrou du morceau en cours est levé.</summary>
    public void Abandon(DateTimeOffset now)
    {
        if (Status != PlayStatus.Pending)
            throw new InvalidOperationException("Seule une partie en cours peut être abandonnée.");

        Status = PlayStatus.Abandoned;
        EndedAt = now;
        CurrentPosition = null;
        CurrentListenedSeconds = null;
        CurrentFailedAttempts = 0;
        CurrentHintLevel = 0;
        CurrentArtistFound = false;
        CurrentTitleFound = false;
    }

    /// <summary>La position du morceau en cours : le premier sans réponse (N + 1 une fois tous répondus).</summary>
    public int NextPosition => _answers.Count + 1;

    public static PlaySession Start(Guid playerId, int challengeId, DateTimeOffset now) =>
        new() { PlayerId = playerId, ChallengeId = challengeId, Status = PlayStatus.Pending, StartedAt = now };

    /// <summary>Ce morceau est-il celui qu'on peut jouer maintenant ? <paramref name="trackCount"/> est le nombre réel de morceaux du défi.</summary>
    public PlayTurn TurnOf(int position, int trackCount)
    {
        if (position < 1 || position > trackCount)
            return PlayTurn.Unknown;
        if (position < NextPosition)
            return PlayTurn.AlreadyAnswered;
        return position == NextPosition ? PlayTurn.Current : PlayTurn.NotYet;
    }

    /// <summary>La manche du morceau en cours, reconstituée de la partie.</summary>
    public TrackRound RoundOfCurrentTrack() =>
        CurrentPosition != NextPosition ? TrackRound.Start : TrackRound.Resume(CurrentListenedSeconds ?? 0);

    /// <summary>Le niveau de l'indice déjà pris sur le morceau en cours (0 si aucun, ou si le verrou est sur un autre morceau).</summary>
    public int HintLevelOfCurrentTrack => CurrentPosition == NextPosition ? CurrentHintLevel : 0;

    /// <summary>Les indices déjà pris dans le défi : ceux des morceaux répondus, plus celui du morceau en cours.</summary>
    public int HintsUsed => _answers.Count(a => a.HintLevel > 0) + (HintLevelOfCurrentTrack > 0 ? 1 : 0);

    public bool CanTakeHint(int hintsPerChallenge) => RoundRuleChecks.CanTakeHint(HintLevelOfCurrentTrack, HintsUsed, hintsPerChallenge);

    /// <summary>Prend l'indice du morceau en cours au niveau que l'écoute vue par le serveur ouvre. Le niveau est figé : un second appel ne change rien.</summary>
    public void TakeHint(int level, int hintsPerChallenge)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(level, 1);
        ArgumentOutOfRangeException.ThrowIfGreaterThan(level, TrackHints.LevelCount);
        if (HintLevelOfCurrentTrack > 0)
            return;
        if (!CanTakeHint(hintsPerChallenge))
            throw new InvalidOperationException("Tous les indices du défi sont pris.");

        var floor = CurrentPosition == NextPosition ? CurrentListenedSeconds : null;
        CurrentPosition = (short)NextPosition;
        CurrentListenedSeconds = floor ?? 0;
        CurrentHintLevel = (short)level;
    }

    /// <summary>Les tentatives déjà ratées sur le morceau en cours (0 si le verrou est sur un autre morceau).</summary>
    public int FailedAttemptsOfCurrentTrack => CurrentPosition == NextPosition ? CurrentFailedAttempts : 0;

    /// <summary>
    /// Note la première tentative ratée du morceau en cours (avec ce qu'elle avait de juste) : le palier annoncé devient le plancher d'écoute, la seconde
    /// tentative ne peut pas annoncer un palier plus court.
    /// </summary>
    public void RecordFailedAttempt(decimal claimedSeconds, bool artistFound, bool titleFound)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(claimedSeconds);
        var floor = CurrentPosition == NextPosition ? CurrentListenedSeconds ?? 0 : 0;
        CurrentPosition = (short)NextPosition;
        CurrentListenedSeconds = Math.Max(floor, claimedSeconds);
        CurrentFailedAttempts = 1;
        CurrentArtistFound = artistFound;
        CurrentTitleFound = titleFound;
    }

    /// <summary>La seconde tentative est-elle offerte ? Voir <see cref="RoundRuleChecks.CanOfferRetry"/>.</summary>
    public bool CanOfferRetry(bool retryEnabled, decimal claimedSeconds, bool blankAnswer, bool foundBoth) =>
        RoundRuleChecks.CanOfferRetry(retryEnabled, FailedAttemptsOfCurrentTrack, claimedSeconds, blankAnswer, foundBoth);

    /// <summary>Enregistre la manche du morceau en cours (ce que <see cref="TrackRound.Listen"/> a rendu).</summary>
    public void KeepRound(TrackRound round)
    {
        ArgumentNullException.ThrowIfNull(round);
        CurrentPosition = (short)NextPosition;
        CurrentListenedSeconds = round.ListenedSeconds;
    }

    /// <summary>
    /// Note la réponse au morceau en cours, libère le verrou, et termine la partie si c'était le dernier morceau. Le verdict seul est gardé, jamais le
    /// texte tapé par le joueur.
    /// </summary>
    /// <returns>Vrai si cette réponse termine la partie.</returns>
    public bool Answer(RoundOutcome outcome, int score, int trackCount, DateTimeOffset now)
    {
        ArgumentNullException.ThrowIfNull(outcome);
        _answers.Add(new PlayAnswer(Id, (short)NextPosition, outcome, score, (short)HintLevelOfCurrentTrack, now));
        TotalScore += score;
        TotalListenedSeconds += outcome.ListenedSeconds;
        CurrentPosition = null;
        CurrentListenedSeconds = null;
        CurrentFailedAttempts = 0;
        CurrentHintLevel = 0;
        CurrentArtistFound = false;
        CurrentTitleFound = false;

        if (_answers.Count < trackCount)
            return false;

        Status = PlayStatus.Completed;
        EndedAt = now;
        return true;
    }
}

/// <summary>La réponse à un morceau du défi : le verdict et les points, jamais le texte tapé.</summary>
public sealed class PlayAnswer
{
    private PlayAnswer()
    {
    }

    internal PlayAnswer(int sessionId, short position, RoundOutcome outcome, int score, short hintLevel, DateTimeOffset answeredAt)
    {
        SessionId = sessionId;
        Position = position;
        ListenedSeconds = outcome.ListenedSeconds;
        ArtistCorrect = outcome.ArtistCorrect;
        TitleCorrect = outcome.TitleCorrect;
        Score = score;
        HintLevel = hintLevel;
        AnsweredAt = answeredAt;
    }

    public int SessionId { get; private set; }

    public short Position { get; private set; }

    public decimal ListenedSeconds { get; private set; }

    public bool ArtistCorrect { get; private set; }

    public bool TitleCorrect { get; private set; }

    public int Score { get; private set; }

    /// <summary>Le niveau de l'indice pris sur ce morceau (0 : aucun). Compte dans le plafond d'indices du défi.</summary>
    public short HintLevel { get; private set; }

    public DateTimeOffset AnsweredAt { get; private set; }
}

/// <summary>L'accès aux parties. Pas de repository générique : chaque méthode dit ce qu'elle sert.</summary>
public interface IPlaySessionStore
{
    /// <summary>Ajoute une partie ; son identifiant est attribué tout de suite.</summary>
    ValueTask AddAsync(PlaySession session, CancellationToken ct);

    /// <summary>La partie de ce joueur sur ce défi, réponses comprises, ou <c>null</c>.</summary>
    Task<PlaySession?> FindAsync(Guid playerId, int challengeId, CancellationToken ct);

    /// <summary>La partie de cet identifiant si elle est à ce joueur, réponses comprises, verrouillée jusqu'à la fin de la transaction ; <c>null</c> sinon.</summary>
    Task<PlaySession?> FindForUpdateAsync(int sessionId, Guid playerId, CancellationToken ct);

    /// <summary>Verrou de la transaction en cours, propre à ce joueur : deux démarrages simultanés ne font qu'une partie. Exige une transaction.</summary>
    Task LockPlayerStartAsync(Guid playerId, CancellationToken ct);
}
