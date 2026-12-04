using FluentValidation;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Catalogue.Domain;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Deezer;
using InSeconds.Infrastructure.RateLimiting;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Options;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Catalogue.Application;

// Les contributeurs (droit `catalogue.contribute`) proposent des morceaux : ils cherchent chez Deezer, écoutent l'extrait, proposent. La proposition
// arrive dans le sas « À valider » (jamais au pool) et la réponse est toujours « reçu » : un contributeur ne doit rien apprendre du pool (ni qu'un
// morceau y est, ni qu'il a été écarté). Seule une panne de Deezer se dit.

/// <summary>Réglages des contributions, relus à chaud (<c>Catalogue:Contributions:*</c>).</summary>
public sealed class ContributionOptions
{
    public const string Section = "Catalogue:Contributions";

    public const int DefaultMaxSasToTreat = 100;

    /// <summary>Interrupteur : fermé, la recherche rend une liste vide et toute proposition est ignorée (à ouvrir quand on veut les premières).</summary>
    public bool Enabled { get; set; }

    /// <summary>
    /// Le sas ne reçoit plus de proposition tant qu'il contient déjà autant de candidats à traiter (ni écartés ni introuvables, toutes origines
    /// confondues) : il ne se noie pas, l'admin le vide à son rythme.
    /// </summary>
    public int MaxSasToTreat { get; set; } = DefaultMaxSasToTreat;

    public int EffectiveMaxSasToTreat => MaxSasToTreat > 0 ? MaxSasToTreat : DefaultMaxSasToTreat;
}

/// <summary>Un résultat de la recherche d'un contributeur : jamais de pochette (piège 47) ; l'extrait pour l'écouter avant de proposer.</summary>
/// <param name="PreviewUrl">Extrait de 30 s, signé (15 min, piège 14).</param>
/// <param name="AlreadyProposed">Ce joueur a déjà envoyé ce morceau (et ne l'a pas annulé) : seulement ses propres envois, jamais l'état du pool (piège 54).</param>
public sealed record ContribTrackResult(long DeezerTrackId, string Artist, string Title, int? ReleaseYear, string PreviewUrl, bool AlreadyProposed);

/// <summary>Ce que la recherche a chargé : le droit du joueur, la réponse de Deezer et, parmi les résultats, les morceaux que ce joueur a déjà envoyés.</summary>
public sealed record ContribSearchLookup(bool Allowed, SearchLookup? Search, IReadOnlySet<long> Proposed);

internal static class ContributorAccess
{
    /// <summary>Le joueur de la requête porte le droit contributeur (relu en base, cache d'une minute côté Players).</summary>
    public static async Task<bool> IsContributorAsync(ICurrentPlayer current, IPlayerPermissions permissions, CancellationToken ct) =>
        current.PlayerId is { } playerId && await permissions.HasAsync(playerId, CataloguePermissionKeys.Contribute, ct);
}

public static class ContribSearchEndpoint
{
    private const int Limit = 10;

    public static async Task<ContribSearchLookup> LoadAsync(
        string? q, ICurrentPlayer current, IPlayerPermissions permissions, ITrackSearch search, IOptionsMonitor<ContributionOptions> options,
        ICandidateProposalStore proposals, CancellationToken ct)
    {
        if (!await ContributorAccess.IsContributorAsync(current, permissions, ct))
            return new ContribSearchLookup(false, null, new HashSet<long>());
        // Interrupteur fermé ou requête hors bornes : rien chez Deezer, aucun résultat.
        var result = options.CurrentValue.Enabled && SearchTracksEndpoint.IsSearchable(q) ? await search.SearchAsync(q, Limit, ct) : new SearchLookup.Found([]);
        var proposed = result is SearchLookup.Found found && found.Tracks.Count > 0
            ? await proposals.ActiveAmongAsync(current.PlayerId!.Value, [.. found.Tracks.Select(t => t.DeezerTrackId)], ct)
            : new HashSet<long>();
        return new ContribSearchLookup(true, result, proposed);
    }

    public static ProblemDetails Validate(ContribSearchLookup lookup) => lookup switch
    {
        { Allowed: false } => CatalogueProblems.NotContributor(),
        { Search: SearchLookup.Unavailable } => CatalogueProblems.DeezerUnavailable(),
        _ => WolverineContinue.NoProblems,
    };

    /// <summary>
    /// <c>GET /api/catalogue/contrib/search?q=</c> : la recherche d'un contributeur, directement chez Deezer. Identique que le morceau soit déjà au pool
    /// ou non (aucun indice sur le pool) ; seule marque : <c>alreadyProposed</c>, d'après ses propres envois (un envoi resté sans suite est marqué comme un envoi retenu). Les morceaux sans extrait sont écartés (impossibles à proposer). Jamais le texte cherché dans un journal
    /// (piège 36). 401 sans identité, 403 <c>catalogue.not_contributor</c> sans le droit, 503 <c>catalogue.deezer_unavailable</c> si Deezer ne répond pas.
    /// </summary>
    [Authorize]
    [WolverineGet("/api/catalogue/contrib/search", OperationId = "contribSearch")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status503ServiceUnavailable)]
    [EnableRateLimiting(RateLimitPolicies.ContributionSearch)]
    public static IReadOnlyList<ContribTrackResult> Get([NotBody] ContribSearchLookup lookup) =>
    [
        .. ((SearchLookup.Found)lookup.Search!).Tracks
            .Where(t => !string.IsNullOrEmpty(t.PreviewUrl))
            .Select(t => new ContribTrackResult(t.DeezerTrackId, t.Artist, t.Title, t.ReleaseYear, t.PreviewUrl!, lookup.Proposed.Contains(t.DeezerTrackId))),
    ];
}

/// <param name="ProposalsOpen">L'interrupteur des propositions (<c>Catalogue:Contributions:Enabled</c>) est ouvert.</param>
public sealed record ContribStatusResponse(bool ProposalsOpen);

public static class ContribStatusEndpoint
{
    public static async Task<ContribStatusLookup> LoadAsync(
        ICurrentPlayer current, IPlayerPermissions permissions, IOptionsMonitor<ContributionOptions> options, CancellationToken ct) =>
        new(await ContributorAccess.IsContributorAsync(current, permissions, ct), options.CurrentValue.Enabled);

    public static ProblemDetails Validate(ContribStatusLookup lookup) => lookup.Allowed ? WolverineContinue.NoProblems : CatalogueProblems.NotContributor();

    /// <summary>
    /// <c>GET /api/catalogue/contrib/status</c> : les propositions sont-elles ouvertes ? L'écran « Proposer » s'en sert pour dire « pas disponible pour
    /// le moment » au lieu d'une recherche qui ne trouverait jamais rien (interrupteur fermé : liste vide, piège 54). 401 sans identité, 403
    /// <c>catalogue.not_contributor</c> sans le droit.
    /// </summary>
    [Authorize]
    [WolverineGet("/api/catalogue/contrib/status", OperationId = "contribStatus")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    public static ContribStatusResponse Get([NotBody] ContribStatusLookup lookup) => new(lookup.ProposalsOpen);
}

public sealed record ContribStatusLookup(bool Allowed, bool ProposalsOpen);

public sealed record ProposeTrack(long DeezerTrackId);

/// <summary>La réponse à une proposition : toujours « reçu », que le morceau soit nouveau, déjà connu ou refusé.</summary>
public sealed record ProposalReceipt(bool Received);

public sealed class ProposeTrackValidator : AbstractValidator<ProposeTrack>
{
    public ProposeTrackValidator()
    {
        RuleFor(x => x.DeezerTrackId).GreaterThan(0);
    }
}

/// <summary>Ce que la proposition a décidé.</summary>
public enum ProposalAction
{
    /// <summary>Ni droit ni identité.</summary>
    Forbidden,

    /// <summary>Refus silencieux **sans trace** : interrupteur fermé, sas plein, déjà proposé, morceau introuvable chez Deezer (rien de définitif à garder).</summary>
    Ignored,

    /// <summary>
    /// Refus silencieux **définitif**, qui laisse une ligne « sans suite » : déjà au pool, déjà écarté, sans extrait, sous le rang minimal, autre
    /// version d'un morceau connu. La ligne rend la marque « déjà envoyé » identique à celle d'un morceau retenu (piège 54).
    /// </summary>
    NoAction,

    DeezerUnavailable,

    /// <summary>Un candidat neuf à déposer au sas.</summary>
    Deposit,

    /// <summary>Le morceau attend déjà au sas : seule la proposition s'enregistre, pas de second candidat.</summary>
    Attach,
}

/// <param name="Previous">La ligne déjà enregistrée pour ce joueur et ce morceau quand il l'avait annulée : elle repart comme neuve.</param>
public sealed record ProposalPlan(
    ProposalAction Action, Guid PlayerId, DeezerTrack? Track, int? ExistingCandidateId, string? Reason, CandidateProposal? Previous = null);

public static class ProposeTrackEndpoint
{
    public static async Task<ProposalPlan> LoadAsync(
        ProposeTrack request, ICurrentPlayer current, IPlayerPermissions permissions, IOptionsMonitor<ContributionOptions> options,
        IOptionsMonitor<SuggestionOptions> suggestions, ICandidateProposalStore proposals, ICandidateStore candidates, ICatalogueStore catalogue,
        ITrackMetadataSource deezer, CancellationToken ct)
    {
        if (!await ContributorAccess.IsContributorAsync(current, permissions, ct))
            return new ProposalPlan(ProposalAction.Forbidden, Guid.Empty, null, null, null);

        var playerId = current.PlayerId!.Value;
        ProposalPlan Ignore(string reason) => new(ProposalAction.Ignored, playerId, null, null, reason);

        var contributions = options.CurrentValue;
        if (!contributions.Enabled)
            return Ignore("switch_closed");
        var previous = await proposals.FindAsync(playerId, request.DeezerTrackId, ct);
        if (previous is { IsActive: true })
            return Ignore("already_proposed");

        // Le morceau est relu chez Deezer : le contributeur ne fournit qu'un identifiant, jamais un nom.
        var lookup = await deezer.GetTrackAsync(request.DeezerTrackId, ct);
        if (lookup is TrackMetadataLookup.Unavailable)
            return new ProposalPlan(ProposalAction.DeezerUnavailable, playerId, null, null, null);
        if (lookup is not TrackMetadataLookup.Found found)
            return Ignore("not_found_on_deezer");

        var track = found.Track;
        // Sas plein : aucune ligne pour aucun morceau (connu ou neuf), sinon la présence d'une ligne dirait ce que le sas contient (piège 54).
        if (await candidates.CountToTreatAsync(ct) >= contributions.EffectiveMaxSasToTreat)
            return Ignore("sas_full");

        ProposalPlan Definitive(string reason) => new(ProposalAction.NoAction, playerId, track, null, reason, previous);
        if (await candidates.FindByDeezerIdAsync(track.DeezerTrackId, ct) is { } existing)
            return existing.IsDismissed ? Definitive("dismissed") : new ProposalPlan(ProposalAction.Attach, playerId, track, existing.Id, null, previous);

        var filter = await NewTrackFilter.LoadAsync([track.DeezerTrackId], catalogue, candidates, suggestions.CurrentValue.MinRank, ct);
        return filter.Check(track) switch
        {
            NewTrackVerdict.Accepted => new ProposalPlan(ProposalAction.Deposit, playerId, track, null, null, previous),
            var verdict => Definitive(verdict.ToString()),
        };
    }

    public static ProblemDetails Validate(ProposalPlan plan) => plan.Action switch
    {
        ProposalAction.Forbidden => CatalogueProblems.NotContributor(),
        ProposalAction.DeezerUnavailable => CatalogueProblems.DeezerUnavailable(),
        _ => WolverineContinue.NoProblems,
    };

    /// <summary>
    /// <c>POST /api/catalogue/contrib/proposals</c> <c>{ deezerTrackId }</c> : propose un morceau. Il arrive dans le sas « À valider » (déjà lu : le
    /// morceau vient d'être relu chez Deezer), jamais au pool. Réponse toujours <c>{ received: true }</c> : un morceau déjà connu, déjà proposé,
    /// sans extrait, écarté, ou une proposition quand le sas est plein ne se distingue pas d'une proposition retenue. Si le morceau attend
    /// déjà au sas, seule la proposition s'enregistre (un candidat par morceau). 403 <c>catalogue.not_contributor</c> sans le droit, 503
    /// <c>catalogue.deezer_unavailable</c> si Deezer ne répond pas (rien n'est enregistré, le contributeur réessaie). Seule exception à « toujours reçu » : deux propositions du même morceau au même moment (double clic, ou deux contributeurs sur un morceau neuf) font échouer la seconde sur un index unique, 409 <c>catalogue.concurrent_add</c> (le réessai est reçu).
    /// </summary>
    [Authorize]
    [WolverinePost("/api/catalogue/contrib/proposals", OperationId = "contribPropose")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status503ServiceUnavailable)]
    [EnableRateLimiting(RateLimitPolicies.ContributionPropose)]
    public static async Task<ProposalReceipt> Post(
        ProposeTrack request, [NotBody] ProposalPlan plan, ICandidateStore candidates, ICandidateProposalStore proposals, TimeProvider time,
        ILogger<ProposeTrack> logger, CancellationToken ct)
    {
        var receipt = new ProposalReceipt(true);
        if (plan.Action == ProposalAction.Ignored)
        {
            CatalogueLog.ProposalIgnored(logger, plan.Reason ?? "unknown");
            return receipt;
        }

        var now = time.GetUtcNow();
        if (plan.Action == ProposalAction.NoAction)
        {
            var track0 = plan.Track!;
            if (plan.Previous is { } old)
                old.Reopen(null, noAction: true, now);
            else
                await proposals.AddAsync(CandidateProposal.CreateNoAction(plan.PlayerId, track0.DeezerTrackId, track0.Artist, track0.Title, now), ct);
            CatalogueLog.ProposalIgnored(logger, plan.Reason ?? "unknown");
            return receipt;
        }

        var track = plan.Track!;
        var candidateId = plan.ExistingCandidateId;
        if (plan.Action == ProposalAction.Deposit)
        {
            var candidate = Candidate.CreateContributed(TrackMapping.ToMetadata(track), now);
            await candidates.AddCandidateAsync(candidate, ct);
            candidateId = candidate.Id;
        }

        if (plan.Previous is { } previous)
            previous.Reopen(candidateId, noAction: false, now);
        else
            await proposals.AddAsync(new CandidateProposal(plan.PlayerId, track.DeezerTrackId, track.Artist, track.Title, candidateId, now), ct);
        CatalogueLog.ProposalRecorded(logger, plan.Action == ProposalAction.Deposit ? "new" : "already_in_sas");
        return receipt;
    }
}

/// <summary>Un envoi du joueur dans « Tes envois » : le morceau et la date. **Jamais la décision de l'admin** ni « sans suite » (piège 54).</summary>
public sealed record ProposalItem(long DeezerTrackId, string Artist, string Title, DateTimeOffset ProposedAt);

public sealed record ProposalListLookup(bool Allowed, IReadOnlyList<CandidateProposal> Proposals);

public static class ListProposalsEndpoint
{
    /// <summary>Les envois les plus récents d'un joueur : au-delà, le plus ancien n'est plus listé (les filtres du front travaillent sur cette liste).</summary>
    public const int Limit = 500;

    public static async Task<ProposalListLookup> LoadAsync(
        ICurrentPlayer current, IPlayerPermissions permissions, ICandidateProposalStore proposals, CancellationToken ct) =>
        await ContributorAccess.IsContributorAsync(current, permissions, ct)
            ? new ProposalListLookup(true, await proposals.ListActiveAsync(current.PlayerId!.Value, Limit, ct))
            : new ProposalListLookup(false, []);

    public static ProblemDetails Validate(ProposalListLookup lookup) => lookup.Allowed ? WolverineContinue.NoProblems : CatalogueProblems.NotContributor();

    /// <summary>
    /// <c>GET /api/catalogue/contrib/proposals</c> : « Tes envois », les morceaux que ce contributeur a lui-même proposés et n'a pas annulés, les plus
    /// récents d'abord. Chaque ligne n'a que le morceau et la date : un envoi retenu, écarté ou resté sans suite se lit pareil (piège 54). Fonctionne
    /// interrupteur fermé (l'historique reste lisible). 401 sans identité, 403 <c>catalogue.not_contributor</c> sans le droit.
    /// </summary>
    [Authorize]
    [WolverineGet("/api/catalogue/contrib/proposals", OperationId = "contribListProposals")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    public static IReadOnlyList<ProposalItem> Get([NotBody] ProposalListLookup lookup) =>
        [.. lookup.Proposals.Select(p => new ProposalItem(p.DeezerTrackId, p.Artist, p.Title, p.ProposedAt))];
}

public sealed record WithdrawLookup(bool Allowed, CandidateProposal? Proposal);

public static class WithdrawProposalEndpoint
{
    public static async Task<WithdrawLookup> LoadAsync(
        long deezerTrackId, ICurrentPlayer current, IPlayerPermissions permissions, ICandidateProposalStore proposals, CancellationToken ct) =>
        await ContributorAccess.IsContributorAsync(current, permissions, ct)
            ? new WithdrawLookup(true, await proposals.FindAsync(current.PlayerId!.Value, deezerTrackId, ct))
            : new WithdrawLookup(false, null);

    public static ProblemDetails Validate(WithdrawLookup lookup) => lookup.Allowed ? WolverineContinue.NoProblems : CatalogueProblems.NotContributor();

    /// <summary>
    /// <c>DELETE /api/catalogue/contrib/proposals/{deezerTrackId}</c> : annule un de ses envois. La ligne n'est pas supprimée (elle sert à une reproposition et à l'export) :
    /// elle ne compte plus dans « proposé par N » ni dans « Tes envois », et le morceau peut être reproposé. **Ne touche jamais au candidat du sas**,
    /// quelle que soit la décision de l'admin : le joueur peut annuler n'importe lequel de ses envois, sans rien apprendre. 204 aussi pour un morceau
    /// qu'il n'a jamais envoyé ou déjà annulé (idempotent). 403 <c>catalogue.not_contributor</c> sans le droit.
    /// </summary>
    [Authorize]
    [WolverineDelete("/api/catalogue/contrib/proposals/{deezerTrackId}", OperationId = "contribWithdrawProposal")]
    [EmptyResponse]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    [EnableRateLimiting(RateLimitPolicies.ContributionPropose)]
    public static void Delete(long deezerTrackId, [NotBody] WithdrawLookup lookup, TimeProvider time) => lookup.Proposal?.Withdraw(time.GetUtcNow());
}

/// <summary>Ce que la réécoute d'un envoi a trouvé : le droit, l'envoi du joueur (actif), et la réponse de Deezer pour son extrait.</summary>
public sealed record ProposalPreviewLookup(bool Allowed, bool Own, PreviewLookup? Preview);

public static class GetProposalPreviewEndpoint
{
    public static async Task<ProposalPreviewLookup> LoadAsync(
        long deezerTrackId, ICurrentPlayer current, IPlayerPermissions permissions, ICandidateProposalStore proposals, IPreviewProvider previews,
        CancellationToken ct)
    {
        if (!await ContributorAccess.IsContributorAsync(current, permissions, ct))
            return new ProposalPreviewLookup(false, false, null);
        var own = await proposals.FindAsync(current.PlayerId!.Value, deezerTrackId, ct);
        return own is { IsActive: true }
            ? new ProposalPreviewLookup(true, true, await previews.GetPreviewAsync(deezerTrackId, ct))
            : new ProposalPreviewLookup(true, false, null);
    }

    public static ProblemDetails Validate(ProposalPreviewLookup lookup) => lookup switch
    {
        { Allowed: false } => CatalogueProblems.NotContributor(),
        { Own: false } => CatalogueProblems.CandidateNotFound(),
        { Preview: PreviewLookup.Unavailable } => CatalogueProblems.DeezerUnavailable(),
        // Sans extrait : même réponse qu'une panne, jamais un 404 (piège 54 : le joueur n'apprend rien du pool)
        { Preview: PreviewLookup.Missing } => CatalogueProblems.DeezerUnavailable(),
        _ => WolverineContinue.NoProblems,
    };

    /// <summary>
    /// <c>GET /api/catalogue/contrib/proposals/{deezerTrackId}/preview</c> : une adresse d'extrait neuve pour réécouter un de ses envois (demandée à
    /// Deezer à chaque clic, elle expire au bout de 15 min, piège 14). Seulement un morceau qu'il a envoyé et pas annulé : sinon 404
    /// <c>catalogue.candidate_not_found</c>, toujours le même (aucun indice sur le pool). 403 sans le droit ; 503 si Deezer ne répond pas.
    /// </summary>
    [Authorize]
    [WolverineGet("/api/catalogue/contrib/proposals/{deezerTrackId}/preview", OperationId = "contribProposalPreview")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status503ServiceUnavailable)]
    [EnableRateLimiting(RateLimitPolicies.ContributionSearch)]
    public static CandidatePreview Get([NotBody] ProposalPreviewLookup lookup) => new(((PreviewLookup.Found)lookup.Preview!).Url);
}
