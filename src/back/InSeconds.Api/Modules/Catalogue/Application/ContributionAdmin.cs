using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Players.Contracts;
using Microsoft.Extensions.Options;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Catalogue.Application;

// Ce que l'admin voit des contributeurs : un résumé (les réglages sont dans la page Réglages), et la fiche d'un compte (ce qu'il a proposé et ce qu'on en a fait). Le sas montre de son
// côté qui a proposé un candidat (`ListCandidatesEndpoint`). Les routes `/api/admin*` reçoivent la policy Admin toutes seules.

/// <param name="Enabled">L'interrupteur des propositions (<c>Catalogue:Contributions:Enabled</c>), en lecture seule : il se règle dans la page Réglages.</param>
/// <param name="Contributors">Les comptes qui ont le droit contributeur.</param>
/// <param name="ProposalsThisWeek">Les propositions des 7 derniers jours.</param>
public sealed record ContributionsSummaryResponse(bool Enabled, int Contributors, int ProposalsThisWeek);

public static class GetContributionsSummaryEndpoint
{
    /// <summary><c>GET /api/admin/catalogue/contributions/summary</c> : l'état de l'interrupteur et un résumé (contributeurs, propositions de la semaine), pour l'écran Sources.</summary>
    [WolverineGet("/api/admin/catalogue/contributions/summary", OperationId = "getContributionsSummary")]
    public static async Task<ContributionsSummaryResponse> Get(
        IOptionsMonitor<ContributionOptions> options, IPlayerPermissions permissions, ICatalogueQueries queries, TimeProvider time, CancellationToken ct)
    {
        var contributors = await permissions.ListPlayersWithAsync(CataloguePermissionKeys.Contribute, ct);
        var thisWeek = await queries.CountProposalsSinceAsync(time.GetUtcNow().AddDays(-7), ct);
        return new ContributionsSummaryResponse(options.CurrentValue.Enabled, contributors.Count, thisWeek);
    }
}

/// <param name="Pseudo">Le pseudo du compte ; vide si le compte n'existe plus (ses propositions ont alors disparu aussi).</param>
/// <param name="Recent">Les propositions les plus récentes d'abord, au plus <see cref="GetContributorEndpoint.HistoryLimit"/>.</param>
/// <param name="Voted">Le nombre de morceaux sur lesquels le compte a voté.</param>
/// <param name="RecentVotes">Ses votes les plus récents d'abord (le dernier avis du compte sur chaque morceau), au plus <see cref="GetContributorEndpoint.HistoryLimit"/>.</param>
public sealed record ContributorResponse(
    Guid PlayerId, string? Pseudo, int Proposed, int Pending, int Added, int Dismissed, IReadOnlyList<ProposalHistoryItem> Recent, int Voted,
    IReadOnlyList<VoteHistoryItem> RecentVotes);

public static class GetContributorEndpoint
{
    public const int HistoryLimit = 200;

    /// <summary>
    /// <c>GET /api/admin/catalogue/contributors/{playerId}</c> : ce qu'un compte a proposé (le décompte de tout, et les plus récentes propositions
    /// datées, avec ce que l'admin en a fait ; et ses votes, le dernier avis sur chaque morceau, datés). Un compte qui n'a rien proposé ou qui n'existe pas : une fiche à zéro, jamais une erreur.
    /// </summary>
    [WolverineGet("/api/admin/catalogue/contributors/{playerId}", OperationId = "getContributor")]
    public static async Task<ContributorResponse> Get(Guid playerId, ICatalogueQueries queries, IPlayerDirectory directory, CancellationToken ct)
    {
        var history = await queries.GetContributorHistoryAsync(playerId, HistoryLimit, ct);
        var pseudos = await directory.GetPseudosAsync([playerId], ct);
        return new ContributorResponse(
            playerId, pseudos.GetValueOrDefault(playerId), history.Pending + history.Added + history.Dismissed, history.Pending, history.Added, history.Dismissed, history.Recent,
            history.Voted, history.RecentVotes);
    }
}
