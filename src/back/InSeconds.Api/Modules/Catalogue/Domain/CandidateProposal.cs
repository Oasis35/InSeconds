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

    /// <summary>
    /// Sans suite : le morceau était déjà connu (au pool, écarté, autre version) ou inutilisable (sans extrait, sous le rang minimal). La ligne existe
    /// pour que le joueur retrouve son envoi et que la recherche le marque comme pour un morceau retenu : sans elle, l'absence de marque dirait « déjà
    /// connu » (piège 54). Jamais montrée telle quelle au joueur, ni exportée ; la décision de l'admin ne la change pas.
    /// </summary>
    NoAction = 3,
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

    /// <summary>L'envoi annulé par le joueur (la ligne reste, ni le joueur ni l'admin ne la lisent, seule une nouvelle proposition du même morceau la rouvre). Vide : envoi actif.</summary>
    public DateTimeOffset? WithdrawnAt { get; private set; }

    public bool IsActive => WithdrawnAt is null;

    /// <summary>Un envoi sans suite : le morceau était déjà connu ou inutilisable (<see cref="ProposalOutcome.NoAction"/>).</summary>
    public static CandidateProposal CreateNoAction(Guid playerId, long deezerTrackId, string artist, string title, DateTimeOffset now)
    {
        var proposal = new CandidateProposal(playerId, deezerTrackId, artist, title, null, now);
        proposal.Outcome = ProposalOutcome.NoAction;
        return proposal;
    }

    /// <summary>Le joueur annule son envoi : l'admin garde la ligne, elle ne compte plus et le joueur ne la voit plus.</summary>
    public void Withdraw(DateTimeOffset now) => WithdrawnAt ??= now;

    /// <summary>
    /// Le joueur repropose un morceau qu'il avait annulé : la même ligne repart comme neuve (une ligne par joueur et par morceau), avec le résultat
    /// du traitement de cette nouvelle proposition.
    /// </summary>
    public void Reopen(int? candidateId, bool noAction, DateTimeOffset now)
    {
        WithdrawnAt = null;
        ProposedAt = now;
        CandidateId = candidateId;
        Outcome = noAction ? ProposalOutcome.NoAction : ProposalOutcome.Pending;
        DecidedAt = null;
    }

    /// <summary>Note ce que l'admin a décidé du morceau (ajouté, écarté), ou le remet à « en attente » (écart annulé). Un envoi sans suite n'en change pas.</summary>
    public void Decide(ProposalOutcome outcome, DateTimeOffset now)
    {
        if (Outcome == ProposalOutcome.NoAction)
            return;
        Outcome = outcome;
        DecidedAt = outcome == ProposalOutcome.Pending ? null : now;
    }

    private static string Truncate(string text) => text.Length > MaxTextLength ? text[..MaxTextLength] : text;
}
