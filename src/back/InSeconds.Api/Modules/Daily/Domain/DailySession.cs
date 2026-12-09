using InSeconds.Api.Modules.Gameplay.Contracts;

namespace InSeconds.Api.Modules.Daily.Domain;

/// <summary>État d'une partie (colonne <c>status</c>).</summary>
public enum SessionStatus : short
{
    /// <summary>En cours : le joueur peut la reprendre.</summary>
    Pending = 0,

    /// <summary>Tous les morceaux du défi ont reçu une réponse.</summary>
    Completed = 1,

    /// <summary>Le joueur a cliqué sur « Abandonner ».</summary>
    Abandoned = 2,

    /// <summary>Une partie restée en cours que l'expiration paresseuse (au démarrage d'une partie du jour suivant) a basculée : le joueur est parti sans terminer ni abandonner.</summary>
    Expired = 3,
}

/// <summary>Pourquoi une action sur le morceau en cours est refusée (piège 35).</summary>
public enum TrackTurn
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
/// La partie d'un joueur sur le défi d'un jour : une seule par joueur et par défi.
/// <para>
/// **Le morceau en cours est toujours le premier sans réponse** : les morceaux se jouent dans l'ordre, et on ne déplace jamais ce
/// verrou (piège 35). La partie y range ce que sa <see cref="TrackRound"/> garde (durée écoutée), sans que
/// le client le fournisse jamais. Elle se termine d'elle-même quand elle atteint le nombre **réel** de morceaux du défi (piège 38).
/// </para>
/// </summary>
public sealed class DailySession
{
    private readonly List<SessionAnswer> _answers = [];

    private DailySession()
    {
    }

    /// <summary>Attribué dès l'ajout (séquence) : la réponse de démarrage le porte avant l'enregistrement.</summary>
    public int Id { get; private set; }

    public Guid PlayerId { get; private set; }

    public int ChallengeId { get; private set; }

    public SessionStatus Status { get; private set; }

    public DateTimeOffset StartedAt { get; private set; }

    public DateTimeOffset? EndedAt { get; private set; }

    public int TotalScore { get; private set; }

    public decimal TotalListenedSeconds { get; private set; }

    /// <summary>Le morceau sur lequel porte <see cref="CurrentListenedSeconds"/> (le verrou), vide tant que le joueur n'a rien écouté dessus.</summary>
    public short? CurrentPosition { get; private set; }

    /// <summary>Le plancher d'écoute du morceau verrouillé : ce que le serveur a vu (jamais ce que le client annonce).</summary>
    public decimal? CurrentListenedSeconds { get; private set; }

    /// <summary>
    /// Les réponses fausses déjà données sur le morceau verrouillé (0 ou 1) : après une réponse qui n'est pas complète, le joueur a **une** seconde tentative,
    /// définitive. Jamais envoyé par le client.
    /// </summary>
    public short CurrentFailedAttempts { get; private set; }

    /// <summary>Ce que la tentative ratée du morceau en cours avait de juste : l'artiste (piège 51 : dit au joueur, jamais la bonne réponse). Faux hors seconde tentative.</summary>
    public bool CurrentArtistFound { get; private set; }

    /// <summary>Ce que la tentative ratée du morceau en cours avait de juste : le titre.</summary>
    public bool CurrentTitleFound { get; private set; }

    /// <summary>
    /// Le niveau de l'indice pris sur le morceau verrouillé (0 : aucun), **figé à la prise** : écouter plus ensuite ne l'enrichit pas. Jamais envoyé
    /// par le client : le serveur le déduit de l'écoute qu'il a vue (piège 35).
    /// </summary>
    public short CurrentHintLevel { get; private set; }

    /// <summary>Gels consommés par la complétion (relu pour les toasts de fin de partie).</summary>
    public short FreezesUsed { get; private set; }

    /// <summary>Un gel a été gagné par la complétion.</summary>
    public bool FreezeEarned { get; private set; }

    public IReadOnlyList<SessionAnswer> Answers => _answers;

    public int AnsweredCount => _answers.Count;

    /// <summary>La position du morceau en cours : le premier sans réponse (N + 1 une fois tous répondus).</summary>
    public int NextPosition => _answers.Count + 1;

    public static DailySession Start(Guid playerId, int challengeId, DateTimeOffset now) =>
        new() { PlayerId = playerId, ChallengeId = challengeId, Status = SessionStatus.Pending, StartedAt = now };

    /// <summary>
    /// Ce morceau est-il celui qu'on peut jouer maintenant ? <paramref name="trackCount"/> est le nombre **réel** de morceaux du défi.
    /// </summary>
    public TrackTurn TurnOf(int position, int trackCount)
    {
        if (position < 1 || position > trackCount)
            return TrackTurn.Unknown;
        if (position < NextPosition)
            return TrackTurn.AlreadyAnswered;
        return position == NextPosition ? TrackTurn.Current : TrackTurn.NotYet;
    }

    /// <summary>La manche du morceau en cours, reconstituée de la partie.</summary>
    public TrackRound RoundOfCurrentTrack()
    {
        if (CurrentPosition != NextPosition)
            return TrackRound.Start;
        return TrackRound.Resume(CurrentListenedSeconds ?? 0);
    }

    /// <summary>Le niveau de l'indice déjà pris sur le morceau en cours (0 si aucun, ou si le verrou est sur un autre morceau).</summary>
    public int HintLevelOfCurrentTrack => CurrentPosition == NextPosition ? CurrentHintLevel : 0;

    /// <summary>
    /// Un indice peut-il être pris sur le morceau en cours ? Toujours si le joueur en a déjà pris un dessus (il lui est rendu tel quel), sinon tant que le
    /// stock du défi (<paramref name="hintsPerChallenge"/>) n'est pas épuisé : l'invariant « pas plus de N indices par défi » vit ici, pas dans l'endpoint.
    /// </summary>
    public bool CanTakeHint(int hintsPerChallenge) => RoundRuleChecks.CanTakeHint(HintLevelOfCurrentTrack, HintsUsed, hintsPerChallenge);

    /// <summary>Les indices déjà pris dans le défi : ceux des morceaux répondus, plus celui du morceau en cours.</summary>
    public int HintsUsed => _answers.Count(a => a.HintLevel > 0) + (HintLevelOfCurrentTrack > 0 ? 1 : 0);

    /// <summary>
    /// Prend l'indice du morceau en cours au niveau que l'écoute vue par le serveur ouvre. Le niveau est figé : un second appel ne change rien.
    /// Le plancher d'écoute et le verrou du morceau sont posés (piège 35), l'écoute déjà vue est gardée.
    /// </summary>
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
    /// Note la première tentative ratée du morceau en cours (avec ce qu'elle avait de juste) : le joueur n'a plus qu'une tentative. Le palier annoncé devient le plancher d'écoute
    /// (la seconde tentative ne peut pas annoncer un palier plus court : le prix suit le **dernier** palier écouté).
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

    /// <summary>
    /// La seconde tentative est-elle offerte ? Seulement si le réglage est actif, si le morceau n'a pas encore de tentative ratée, pour un morceau avec
    /// extrait (palier 0 : rien à retenter), pour une réponse qui n'est ni « passer » ni vide, et si l'artiste et le titre ne sont pas tous deux trouvés.
    /// </summary>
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
    /// Note la réponse au morceau en cours, libère le verrou, et termine la partie si c'était le dernier morceau. Le verdict seul est
    /// gardé, jamais le texte tapé par le joueur (minimisation RGPD : rien ne le relisait, colonnes retirées le 16/10/2026).
    /// </summary>
    /// <returns>Vrai si cette réponse termine la partie.</returns>
    public bool Answer(
        RoundOutcome outcome, int score, bool wasExtended, int trackCount, DateTimeOffset now)
    {
        ArgumentNullException.ThrowIfNull(outcome);
        _answers.Add(new SessionAnswer(Id, (short)NextPosition, outcome, score, wasExtended, (short)HintLevelOfCurrentTrack, now));
        TotalScore += score;
        TotalListenedSeconds += outcome.ListenedSeconds;
        ReleaseLock();

        if (_answers.Count < trackCount)
            return false;

        Status = SessionStatus.Completed;
        EndedAt = now;
        return true;
    }

    public void RecordStreakEffect(StreakCompletion completion)
    {
        FreezesUsed = (short)completion.FreezesUsed;
        FreezeEarned = completion.FreezeEarned;
    }

    public void Abandon(DateTimeOffset now)
    {
        Status = SessionStatus.Abandoned;
        EndedAt = now;
    }

    /// <summary>Expiration paresseuse : **pas** <see cref="SessionStatus.Abandoned"/>, que les statistiques de l'admin distinguent.</summary>
    public void Expire(DateTimeOffset now)
    {
        Status = SessionStatus.Expired;
        EndedAt = now;
    }

    private void ReleaseLock()
    {
        CurrentPosition = null;
        CurrentListenedSeconds = null;
        CurrentFailedAttempts = 0;
        CurrentHintLevel = 0;
        CurrentArtistFound = false;
        CurrentTitleFound = false;
    }
}

/// <summary>La réponse à un morceau du défi.</summary>
public sealed class SessionAnswer
{
    private SessionAnswer()
    {
    }

    internal SessionAnswer(
        int sessionId, short position, RoundOutcome outcome, int score, bool wasExtended, short hintLevel, DateTimeOffset answeredAt)
    {
        HintLevel = hintLevel;
        SessionId = sessionId;
        Position = position;
        ListenedSeconds = outcome.ListenedSeconds;
        WasExtended = wasExtended;
        ArtistCorrect = outcome.ArtistCorrect;
        TitleCorrect = outcome.TitleCorrect;
        Score = score;
        AnsweredAt = answeredAt;
    }

    public int SessionId { get; private set; }

    public short Position { get; private set; }

    public decimal ListenedSeconds { get; private set; }

    public bool WasExtended { get; private set; }

    public bool ArtistCorrect { get; private set; }

    public bool TitleCorrect { get; private set; }

    public int Score { get; private set; }

    /// <summary>Le niveau de l'indice pris sur ce morceau (0 : aucun). Compte dans le plafond d'indices du défi.</summary>
    public short HintLevel { get; private set; }

    /// <summary>Vide pour les plus anciennes réponses, dont l'heure n'était pas enregistrée.</summary>
    public DateTimeOffset? AnsweredAt { get; private set; }
}
