namespace InSeconds.Api.Modules.Gameplay.Contracts;

/// <summary>Pourquoi une action sur un morceau est refusée (piège 35).</summary>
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
/// Ce que la partie d'un joueur garde **sur le morceau en cours**, et les règles qui le font évoluer : la même mécanique pour tous les modes (défi du jour,
/// défi sur playlist), écrite une seule fois pour que la correction d'un piège (35, 51 ou 55) ne manque jamais à l'un d'eux.
/// <para>
/// **Le morceau en cours est toujours le premier sans réponse** (piège 35) : les morceaux se jouent dans l'ordre, et on ne déplace jamais ce verrou. Le serveur
/// garde le plancher d'écoute (jamais ce que le client annonce), une seule seconde tentative (piège 51, qui dit ce qui est trouvé et jamais la bonne réponse),
/// et un stock d'indices pour tout le défi (piège 55) dont le niveau est figé à la prise.
/// </para>
/// <para>
/// Classe de base d'entités EF : ses propriétés sont des colonnes de la table de la classe fille (pas d'héritage de table). Le mode apporte ses réponses
/// (<see cref="AnsweredCount"/>, <see cref="AnswersWithHint"/>), son statut, ses scores et sa façon de terminer.
/// </para>
/// </summary>
public abstract class TrackLockedSession
{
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
    /// Le palier de la tentative ratée du morceau en cours : « Garder ma réponse » est payée à ce palier, même si le joueur a écouté plus long
    /// depuis. <c>null</c> hors seconde tentative.
    /// </summary>
    public decimal? CurrentFailedSeconds { get; private set; }

    /// <summary>
    /// Le niveau de l'indice pris sur le morceau verrouillé (0 : aucun), **figé à la prise** : écouter plus ensuite ne l'enrichit pas. Jamais envoyé
    /// par le client : le serveur le déduit de l'écoute qu'il a vue (piège 35).
    /// </summary>
    public short CurrentHintLevel { get; private set; }

    /// <summary>Le nombre de morceaux qui ont reçu leur réponse.</summary>
    public abstract int AnsweredCount { get; }

    /// <summary>Le nombre de réponses données avec un indice (le stock du défi se déduit des réponses : rien d'autre n'est stocké).</summary>
    protected abstract int AnswersWithHint { get; }

    /// <summary>La position du morceau en cours : le premier sans réponse (N + 1 une fois tous répondus).</summary>
    public int NextPosition => AnsweredCount + 1;

    /// <summary>Ce morceau est-il celui qu'on peut jouer maintenant ? <paramref name="trackCount"/> est le nombre **réel** de morceaux du défi (piège 38).</summary>
    public TrackTurn TurnOf(int position, int trackCount)
    {
        if (position < 1 || position > trackCount)
            return TrackTurn.Unknown;
        if (position < NextPosition)
            return TrackTurn.AlreadyAnswered;
        return position == NextPosition ? TrackTurn.Current : TrackTurn.NotYet;
    }

    /// <summary>La manche du morceau en cours, reconstituée de la partie.</summary>
    public TrackRound RoundOfCurrentTrack() =>
        CurrentPosition != NextPosition ? TrackRound.Start : TrackRound.Resume(CurrentListenedSeconds ?? 0);

    /// <summary>Le niveau de l'indice déjà pris sur le morceau en cours (0 si aucun, ou si le verrou est sur un autre morceau).</summary>
    public int HintLevelOfCurrentTrack => CurrentPosition == NextPosition ? CurrentHintLevel : 0;

    /// <summary>Les indices déjà pris dans le défi : ceux des morceaux répondus, plus celui du morceau en cours.</summary>
    public int HintsUsed => AnswersWithHint + (HintLevelOfCurrentTrack > 0 ? 1 : 0);

    /// <summary>
    /// Un indice peut-il être pris sur le morceau en cours ? Toujours si le joueur en a déjà pris un dessus (il lui est rendu tel quel), sinon tant que le
    /// stock du défi (<paramref name="hintsPerChallenge"/>) n'est pas épuisé : l'invariant « pas plus de N indices par défi » vit ici, pas dans l'endpoint.
    /// </summary>
    public bool CanTakeHint(int hintsPerChallenge) => RoundRuleChecks.CanTakeHint(HintLevelOfCurrentTrack, HintsUsed, hintsPerChallenge);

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
        CurrentFailedSeconds = claimedSeconds;
        CurrentArtistFound = artistFound;
        CurrentTitleFound = titleFound;
    }

    /// <summary>
    /// Le joueur peut-il garder ce qu'il a trouvé, sans seconde tentative ? Seulement après une tentative ratée qui avait l'artiste ou le titre.
    /// </summary>
    public bool CanKeepFound => FailedAttemptsOfCurrentTrack > 0 && CurrentFailedSeconds is not null && (CurrentArtistFound || CurrentTitleFound);

    /// <summary>
    /// La réponse gardée : la tentative ratée telle quelle, à **son** palier. Écouter plus ensuite ne change rien à ses points (rien de nouveau
    /// n'est corrigé), et elle se note sans la réduction de la seconde tentative.
    /// </summary>
    public RoundOutcome KeptOutcome()
    {
        if (!CanKeepFound)
            throw new InvalidOperationException("Rien à garder sur le morceau en cours.");
        return new RoundOutcome(CurrentArtistFound, CurrentTitleFound, CurrentFailedSeconds!.Value);
    }

    /// <summary>
    /// La réponse du morceau en cours se note-t-elle au tarif de la seconde tentative ? Oui après une tentative ratée, sauf si le joueur garde
    /// ce qu'il avait trouvé. À lire avant d'enregistrer la réponse, qui lève le verrou.
    /// </summary>
    public bool IsRetryScored(bool retryEnabled, bool keepFound) => !keepFound && retryEnabled && FailedAttemptsOfCurrentTrack > 0;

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

    /// <summary>Lève le verrou du morceau en cours : à la réponse, ou quand la partie se ferme.</summary>
    protected void ReleaseLock()
    {
        CurrentPosition = null;
        CurrentListenedSeconds = null;
        CurrentFailedAttempts = 0;
        CurrentHintLevel = 0;
        CurrentArtistFound = false;
        CurrentTitleFound = false;
        CurrentFailedSeconds = null;
    }
}
