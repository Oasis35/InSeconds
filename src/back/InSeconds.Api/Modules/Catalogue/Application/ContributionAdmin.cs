using FluentValidation;
using InSeconds.Api.Infrastructure.Settings;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Players.Contracts;
using Microsoft.Extensions.Options;
using Wolverine.Attributes;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Catalogue.Application;

// Ce que l'admin voit des contributeurs : leurs réglages, et la fiche d'un compte (ce qu'il a proposé et ce qu'on en a fait). Le sas montre de son
// côté qui a proposé un candidat (`ListCandidatesEndpoint`). Les routes `/api/admin*` reçoivent la policy Admin toutes seules.

/// <param name="Enabled">L'interrupteur des propositions (<c>Catalogue:Contributions:Enabled</c>).</param>
/// <param name="MaxSasToTreat">Le sas ne reçoit plus de proposition tant qu'il a autant de candidats à traiter.</param>
/// <param name="Contributors">Les comptes qui ont le droit contributeur.</param>
/// <param name="ProposalsThisWeek">Les propositions des 7 derniers jours.</param>
public sealed record ContributionsSettingsResponse(bool Enabled, int MaxSasToTreat, int Contributors, int ProposalsThisWeek);

public static class GetContributionsSettingsEndpoint
{
    /// <summary><c>GET /api/admin/catalogue/contributions/settings</c> : l'interrupteur, le plafond du sas et un résumé (contributeurs, propositions de la semaine).</summary>
    [WolverineGet("/api/admin/catalogue/contributions/settings", OperationId = "getContributionsSettings")]
    public static async Task<ContributionsSettingsResponse> Get(
        IOptionsMonitor<ContributionOptions> options, IPlayerPermissions permissions, ICatalogueQueries queries, TimeProvider time, CancellationToken ct)
    {
        var settings = options.CurrentValue;
        var contributors = await permissions.ListPlayersWithAsync(CataloguePermissionKeys.Contribute, ct);
        var thisWeek = await queries.CountProposalsSinceAsync(time.GetUtcNow().AddDays(-7), ct);
        return new ContributionsSettingsResponse(settings.Enabled, settings.EffectiveMaxSasToTreat, contributors.Count, thisWeek);
    }
}

public sealed record UpdateContributionsSettings(bool Enabled, int MaxSasToTreat);

public sealed class UpdateContributionsSettingsValidator : AbstractValidator<UpdateContributionsSettings>
{
    public const int MaxSasToTreatLimit = 500;

    public UpdateContributionsSettingsValidator() => RuleFor(x => x.MaxSasToTreat).InclusiveBetween(1, MaxSasToTreatLimit);
}

public sealed record ContributionsSwitchResponse(bool Enabled, int MaxSasToTreat);

public static class UpdateContributionsSettingsEndpoint
{
    /// <summary>
    /// <c>PUT /api/admin/catalogue/contributions/settings</c> <c>{ enabled, maxSasToTreat }</c> : l'interrupteur et le plafond du sas (1 à 500). Pris
    /// en compte tout de suite (réglages relus à chaud). **Non transactionnelle** : l'écriture recharge la source des réglages, qui doit voir la ligne
    /// déjà enregistrée.
    /// </summary>
    [NonTransactional]
    [WolverinePut("/api/admin/catalogue/contributions/settings", OperationId = "updateContributionsSettings")]
    public static async Task<ContributionsSwitchResponse> Put(UpdateContributionsSettings request, [NotBody] SettingsStore settings, CancellationToken ct)
    {
        await settings.SetAsync($"{ContributionOptions.Section}:{nameof(ContributionOptions.Enabled)}", request.Enabled, ct);
        await settings.SetAsync($"{ContributionOptions.Section}:{nameof(ContributionOptions.MaxSasToTreat)}", request.MaxSasToTreat, ct);
        return new ContributionsSwitchResponse(request.Enabled, request.MaxSasToTreat);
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
