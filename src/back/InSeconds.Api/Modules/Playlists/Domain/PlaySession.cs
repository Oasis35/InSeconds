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

/// <summary>
/// La partie d'un joueur sur un défi playlist : une seule par joueur et par défi (un nouveau lien, tiré de la même playlist, est un nouveau défi). Mêmes
/// règles que la partie du défi du jour (<c>DailySession</c>), qui vivent dans <see cref="TrackLockedSession"/> (le verrou du morceau, la seconde tentative,
/// les indices) et <see cref="RoundRuleChecks"/> pour ne pas dériver. Rien ne compte hors du défi : ni série, ni classement, ni points de groupe.
/// </summary>
public sealed class PlaySession : TrackLockedSession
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

    /// <summary>La partie n'est plus à jouer : terminée par sa dernière réponse, ou abandonnée.</summary>
    public bool IsOver => Status != PlayStatus.Pending;

    public IReadOnlyList<PlayAnswer> Answers => _answers;

    public override int AnsweredCount => _answers.Count;

    protected override int AnswersWithHint => _answers.Count(a => a.HintLevel > 0);

    /// <summary>La partie en cours est close par le clic « Abandonner » : les réponses données et leur score restent, le verrou du morceau en cours est levé.</summary>
    public void Abandon(DateTimeOffset now)
    {
        if (Status != PlayStatus.Pending)
            throw new InvalidOperationException("Seule une partie en cours peut être abandonnée.");

        Status = PlayStatus.Abandoned;
        EndedAt = now;
        ReleaseLock();
    }

    public static PlaySession Start(Guid playerId, int challengeId, DateTimeOffset now) =>
        new() { PlayerId = playerId, ChallengeId = challengeId, Status = PlayStatus.Pending, StartedAt = now };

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
        ReleaseLock();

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

/// <summary>Où se place une partie terminée parmi celles du même lien : sa place (les égalités partagent la meilleure) et le nombre de parties terminées. Des nombres seulement, jamais un joueur.</summary>
public sealed record LinkStanding(int Rank, int Total);

/// <summary>L'accès aux parties. Pas de repository générique : chaque méthode dit ce qu'elle sert.</summary>
public interface IPlaySessionStore
{
    /// <summary>Ajoute une partie ; son identifiant est attribué tout de suite.</summary>
    ValueTask AddAsync(PlaySession session, CancellationToken ct);

    /// <summary>La partie de ce joueur sur ce défi, réponses comprises, ou <c>null</c>.</summary>
    Task<PlaySession?> FindAsync(Guid playerId, int challengeId, CancellationToken ct);

    /// <summary>La partie de cet identifiant si elle est à ce joueur, réponses comprises, verrouillée jusqu'à la fin de la transaction ; <c>null</c> sinon.</summary>
    Task<PlaySession?> FindForUpdateAsync(int sessionId, Guid playerId, CancellationToken ct);

    /// <summary>
    /// La place d'un score parmi les parties **terminées** de ce lien (les autres parties que <paramref name="sessionId"/>, la partie comptée avec son score) : classement
    /// anonyme, sans identifiant de joueur. Une partie abandonnée ne compte pas.
    /// </summary>
    Task<LinkStanding> StandingAsync(int challengeId, int sessionId, int score, CancellationToken ct);

    /// <summary>Le score que le créateur a fait sur son propre lien (sa partie terminée), ou <c>null</c> : le « score à battre » d'un ami.</summary>
    Task<int?> CreatorScoreAsync(int challengeId, Guid creatorId, CancellationToken ct);

    /// <summary>Verrou de la transaction en cours, propre à ce joueur : deux démarrages simultanés ne font qu'une partie. Exige une transaction.</summary>
    Task LockPlayerStartAsync(Guid playerId, CancellationToken ct);
}
