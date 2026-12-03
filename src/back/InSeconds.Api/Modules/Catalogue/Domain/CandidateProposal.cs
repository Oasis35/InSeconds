namespace InSeconds.Api.Modules.Catalogue.Domain;

/// <summary>Ce que l'admin a décidé d'un morceau proposé.</summary>
public enum ProposalOutcome : short
{
    /// <summary>Dans le sas, pas encore décidé.</summary>
    Pending = 0,

    /// <summary>Ajouté au pool.</summary>
    Added = 1,

    /// <summary>Écarté.</summary>
    Dismissed = 2,
}

/// <summary>
/// L'historique des morceaux proposés par les contributeurs : qui a proposé quoi, et ce que l'admin en a fait. **Indépendant du candidat** : l'ajout
/// au pool supprime la ligne du sas, la proposition garde donc son propre nom (artiste, titre) et aucune clé vers <c>candidates</c>. Une ligne
/// par (joueur, morceau) ; deux joueurs qui proposent le même morceau donnent deux lignes pour un seul candidat. Aucune pochette ni extrait
/// (piège 47). Effacée avec le joueur et exportée (piège 48).
/// </summary>
public sealed class CandidateProposal
{
    public const int MaxTextLength = 300;

    private CandidateProposal()
    {
    }

    public CandidateProposal(Guid playerId, long deezerTrackId, string artist, string title, int? candidateId, DateTimeOffset now)
    {
        if (deezerTrackId <= 0)
            throw new ArgumentOutOfRangeException(nameof(deezerTrackId));
        PlayerId = playerId;
        DeezerTrackId = deezerTrackId;
        Artist = Truncate(artist);
        Title = Truncate(title);
        CandidateId = candidateId;
        ProposedAt = now;
    }

    public int Id { get; private set; }

    public Guid PlayerId { get; private set; }

    public long DeezerTrackId { get; private set; }

    public string Artist { get; private set; } = null!;

    public string Title { get; private set; } = null!;

    public DateTimeOffset ProposedAt { get; private set; }

    /// <summary>Le candidat du sas au moment de la proposition (vide ensuite ou si plus rien ne l'y rattache) : pas de clé étrangère, l'ajout le supprime.</summary>
    public int? CandidateId { get; private set; }

    public ProposalOutcome Outcome { get; private set; }

    public DateTimeOffset? DecidedAt { get; private set; }

    /// <summary>Note ce que l'admin a décidé du morceau (ajouté, écarté), ou le remet à « en attente » (écart annulé).</summary>
    public void Decide(ProposalOutcome outcome, DateTimeOffset now)
    {
        Outcome = outcome;
        DecidedAt = outcome == ProposalOutcome.Pending ? null : now;
    }

    private static string Truncate(string text) => text.Length > MaxTextLength ? text[..MaxTextLength] : text;
}
