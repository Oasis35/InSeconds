using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Catalogue.Domain;
using InSeconds.Api.Modules.Players.Contracts;
using Microsoft.EntityFrameworkCore;

namespace InSeconds.Api.Modules.Catalogue.Persistence;

/// <summary>
/// Une proposition dans la copie des données du joueur : le morceau (artiste, titre), la date et, s'il l'a annulée, la date d'annulation. **Jamais la
/// décision de l'admin** ni « sans suite » : l'écran ne les montre pas (piège 54), la copie non plus.
/// </summary>
public sealed record ProposalExport(string Artist, string Title, DateTimeOffset ProposedAt, DateTimeOffset? WithdrawnAt);

/// <summary>Un vote dans la copie des données du joueur : le morceau (artiste, titre), son dernier avis et la date du premier vote (jamais la décision de l'admin).</summary>
public sealed record VoteExport(string Artist, string Title, string Choice, DateTimeOffset VotedAt);

public sealed record CatalogueDataExport(IReadOnlyList<ProposalExport> Proposals, IReadOnlyList<VoteExport> Votes);

/// <summary>
/// Catalogue comme contributeur aux droits d'un joueur (RGPD, piège 48) : sa section « catalogue » de la copie (ses propositions de morceaux et ses
/// votes) et l'effacement de ces données. Appelé par Players dans sa propre transaction, avant la suppression du joueur.
/// </summary>
public sealed class CataloguePlayerData(InSecondsDbContext db) : IPlayerDataContributor
{
    public const string ModuleName = "catalogue";

    public string Module => ModuleName;

    public async Task<object> ExportAsync(Guid playerId, CancellationToken ct)
    {
        var rows = await db.Set<CandidateProposal>().AsNoTracking()
            .Where(p => p.PlayerId == playerId).OrderBy(p => p.ProposedAt).ThenBy(p => p.Id).ToListAsync(ct);
        // L'historique porte tous les votes du joueur, y compris ceux des morceaux déjà décidés (les voix du sas partent avec le candidat).
        var votes = await db.Set<CandidateVoteHistory>().AsNoTracking()
            .Where(v => v.PlayerId == playerId).OrderBy(v => v.VotedAt).ThenBy(v => v.Id).ToListAsync(ct);
        return new CatalogueDataExport(
            [.. rows.Select(p => new ProposalExport(p.Artist, p.Title, p.ProposedAt, p.WithdrawnAt))],
            [.. votes.Select(v => new VoteExport(v.Artist, v.Title, v.Choice.ToString(), v.VotedAt))]);
    }

    public async Task<int> DeleteAsync(Guid playerId, CancellationToken ct)
    {
        var deleted = await db.Set<CandidateVote>().Where(v => v.PlayerId == playerId).ExecuteDeleteAsync(ct);
        deleted += await db.Set<CandidateVoteHistory>().Where(v => v.PlayerId == playerId).ExecuteDeleteAsync(ct);
        return deleted + await db.Set<CandidateProposal>().Where(p => p.PlayerId == playerId).ExecuteDeleteAsync(ct);
    }
}
