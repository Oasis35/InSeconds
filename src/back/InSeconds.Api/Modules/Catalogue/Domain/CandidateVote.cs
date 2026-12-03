namespace InSeconds.Api.Modules.Catalogue.Domain;

/// <summary>Ce qu'un contributeur dit d'un morceau soumis au vote.</summary>
public enum VoteChoice : short
{
    Yes = 0,

    No = 1,

    /// <summary>Il ne connaît pas le morceau : ni pour ni contre, mais l'admin sait que le morceau ne parle pas à tout le monde.</summary>
    DoesNotKnow = 2,
}

/// <summary>
/// La voix d'un contributeur sur un candidat du sas : une par (candidat, joueur), remplacée si le joueur change d'avis. Supprimée avec le candidat
/// (ajouté au pool ou retiré) ; ce qui doit survivre est dans <see cref="CandidateVoteHistory"/>. Les totaux ne sortent que vers l'admin : un
/// contributeur ne voit jamais ceux des autres.
/// </summary>
public sealed class CandidateVote
{
    private CandidateVote()
    {
    }

    public CandidateVote(int candidateId, Guid playerId, VoteChoice choice, DateTimeOffset now)
    {
        CandidateId = candidateId;
        PlayerId = playerId;
        Choice = choice;
        VotedAt = now;
        UpdatedAt = now;
    }

    public int CandidateId { get; private set; }

    public Guid PlayerId { get; private set; }

    public VoteChoice Choice { get; private set; }

    public DateTimeOffset VotedAt { get; private set; }

    public DateTimeOffset UpdatedAt { get; private set; }

    /// <summary>Change d'avis (le même choix ne change rien, pas même la date).</summary>
    public void Change(VoteChoice choice, DateTimeOffset now)
    {
        if (choice == Choice)
            return;
        Choice = choice;
        UpdatedAt = now;
    }
}

/// <summary>
/// L'historique des votes d'un contributeur : qui a voté quoi sur quel morceau, et ce que l'admin en a fait. **Indépendant du candidat**, comme
/// <see cref="CandidateProposal"/> : l'ajout au pool supprime le candidat et ses voix, l'historique garde son propre nom (artiste, titre) et
/// aucune clé vers <c>candidates</c>. Une ligne par (joueur, morceau), créée au premier vote et mise à jour à chaque changement d'avis ; la
/// décision de l'admin se note dessus comme sur les propositions. Effacée avec le joueur et exportée (piège 48).
/// </summary>
public sealed class CandidateVoteHistory
{
    public const int MaxTextLength = 300;

    private CandidateVoteHistory()
    {
    }

    public CandidateVoteHistory(Guid playerId, long deezerTrackId, string artist, string title, VoteChoice choice, DateTimeOffset now)
    {
        if (deezerTrackId <= 0)
            throw new ArgumentOutOfRangeException(nameof(deezerTrackId));
        PlayerId = playerId;
        DeezerTrackId = deezerTrackId;
        Artist = Truncate(artist);
        Title = Truncate(title);
        Choice = choice;
        VotedAt = now;
    }

    public int Id { get; private set; }

    public Guid PlayerId { get; private set; }

    public long DeezerTrackId { get; private set; }

    public string Artist { get; private set; } = null!;

    public string Title { get; private set; } = null!;

    /// <summary>Le dernier avis du joueur.</summary>
    public VoteChoice Choice { get; private set; }

    /// <summary>Le premier vote ; un changement d'avis ne la déplace pas.</summary>
    public DateTimeOffset VotedAt { get; private set; }

    /// <summary>Ce que l'admin a fait du morceau (même énumération que pour les propositions).</summary>
    public ProposalOutcome Outcome { get; private set; }

    public DateTimeOffset? DecidedAt { get; private set; }

    public void ChangeChoice(VoteChoice choice) => Choice = choice;

    /// <summary>Note ce que l'admin a décidé du morceau (ajouté, écarté), ou le remet à « en attente » (écart annulé).</summary>
    public void Decide(ProposalOutcome outcome, DateTimeOffset now)
    {
        Outcome = outcome;
        DecidedAt = outcome == ProposalOutcome.Pending ? null : now;
    }

    private static string Truncate(string text) => text.Length > MaxTextLength ? text[..MaxTextLength] : text;
}
