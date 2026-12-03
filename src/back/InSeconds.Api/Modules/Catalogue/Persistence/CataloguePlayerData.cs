using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Catalogue.Domain;
using InSeconds.Api.Modules.Players.Contracts;
using Microsoft.EntityFrameworkCore;

namespace InSeconds.Api.Modules.Catalogue.Persistence;

/// <summary>Une proposition dans la copie des données du joueur : le morceau (artiste, titre), la date et ce que l'admin en a fait.</summary>
public sealed record ProposalExport(string Artist, string Title, DateTimeOffset ProposedAt, string Outcome, DateTimeOffset? DecidedAt);

public sealed record CatalogueDataExport(IReadOnlyList<ProposalExport> Proposals);

/// <summary>
/// Catalogue comme contributeur aux droits d'un joueur (RGPD, piège 48) : sa section « catalogue » de la copie (ses propositions de morceaux) et
/// l'effacement de ces propositions. Appelé par Players dans sa propre transaction, avant la suppression du joueur.
/// </summary>
public sealed class CataloguePlayerData(InSecondsDbContext db) : IPlayerDataContributor
{
    public const string ModuleName = "catalogue";

    public string Module => ModuleName;

    public async Task<object> ExportAsync(Guid playerId, CancellationToken ct)
    {
        var rows = await db.Set<CandidateProposal>().AsNoTracking()
            .Where(p => p.PlayerId == playerId).OrderBy(p => p.ProposedAt).ThenBy(p => p.Id).ToListAsync(ct);
        return new CatalogueDataExport([.. rows.Select(p => new ProposalExport(p.Artist, p.Title, p.ProposedAt, p.Outcome.ToString(), p.DecidedAt))]);
    }

    public Task<int> DeleteAsync(Guid playerId, CancellationToken ct) =>
        db.Set<CandidateProposal>().Where(p => p.PlayerId == playerId).ExecuteDeleteAsync(ct);
}
