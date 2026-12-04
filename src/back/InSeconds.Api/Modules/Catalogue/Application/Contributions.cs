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
public sealed record ContribTrackResult(long DeezerTrackId, string Artist, string Title, int? ReleaseYear, string PreviewUrl);

/// <summary>Ce que la recherche a chargé : le droit du joueur, et la réponse de Deezer.</summary>
public sealed record ContribSearchLookup(bool Allowed, SearchLookup? Search);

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
        CancellationToken ct)
    {
        if (!await ContributorAccess.IsContributorAsync(current, permissions, ct))
            return new ContribSearchLookup(false, null);
        // Interrupteur fermé ou requête hors bornes : rien chez Deezer, aucun résultat.
        return new ContribSearchLookup(
            true,
            options.CurrentValue.Enabled && SearchTracksEndpoint.IsSearchable(q) ? await search.SearchAsync(q, Limit, ct) : new SearchLookup.Found([]));
    }

    public static ProblemDetails Validate(ContribSearchLookup lookup) => lookup switch
    {
        { Allowed: false } => CatalogueProblems.NotContributor(),
        { Search: SearchLookup.Unavailable } => CatalogueProblems.DeezerUnavailable(),
        _ => WolverineContinue.NoProblems,
    };

    /// <summary>
    /// <c>GET /api/catalogue/contrib/search?q=</c> : la recherche d'un contributeur, directement chez Deezer. Identique que le morceau soit déjà au pool
    /// ou non (aucun indice sur le pool). Les morceaux sans extrait sont écartés (impossibles à proposer). Jamais le texte cherché dans un journal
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
            .Select(t => new ContribTrackResult(t.DeezerTrackId, t.Artist, t.Title, t.ReleaseYear, t.PreviewUrl!)),
    ];
}

/// <param name="ProposalsOpen">L'interrupteur des propositions (<c>Catalogue:Contributions:Enabled</c>) est ouvert.</param>
/// <param name="VotesOpen">L'interrupteur du vote (<c>Catalogue:Votes:Enabled</c>) est ouvert.</param>
public sealed record ContribStatusResponse(bool ProposalsOpen, bool VotesOpen);

public static class ContribStatusEndpoint
{
    public static async Task<ContribStatusLookup> LoadAsync(
        ICurrentPlayer current, IPlayerPermissions permissions, IOptionsMonitor<ContributionOptions> options,
        IOptionsMonitor<VoteOptions> votes, CancellationToken ct) =>
        new(await ContributorAccess.IsContributorAsync(current, permissions, ct), options.CurrentValue.Enabled, votes.CurrentValue.Enabled);

    public static ProblemDetails Validate(ContribStatusLookup lookup) => lookup.Allowed ? WolverineContinue.NoProblems : CatalogueProblems.NotContributor();

    /// <summary>
    /// <c>GET /api/catalogue/contrib/status</c> : les propositions (<c>proposalsOpen</c>) et le vote (<c>votesOpen</c>) sont-ils ouverts ? Les écrans
    /// « Proposer » et « À voter » s'en servent pour dire « pas disponible pour le moment » au lieu d'une liste qui resterait vide (interrupteur
    /// fermé : liste vide, piège 54). 401 sans identité, 403
    /// <c>catalogue.not_contributor</c> sans le droit.
    /// </summary>
    [Authorize]
    [WolverineGet("/api/catalogue/contrib/status", OperationId = "contribStatus")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    public static ContribStatusResponse Get([NotBody] ContribStatusLookup lookup) => new(lookup.ProposalsOpen, lookup.VotesOpen);
}

public sealed record ContribStatusLookup(bool Allowed, bool ProposalsOpen, bool VotesOpen);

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

    /// <summary>Refus silencieux : interrupteur fermé, sas plein, déjà proposé, déjà connu, sans extrait, autre version…</summary>
    Ignored,

    DeezerUnavailable,

    /// <summary>Un candidat neuf à déposer au sas.</summary>
    Deposit,

    /// <summary>Le morceau attend déjà au sas : seule la proposition s'enregistre, pas de second candidat.</summary>
    Attach,
}

public sealed record ProposalPlan(ProposalAction Action, Guid PlayerId, DeezerTrack? Track, int? ExistingCandidateId, string? Reason);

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
        if (await proposals.HasProposedAsync(playerId, request.DeezerTrackId, ct))
            return Ignore("already_proposed");

        // Le morceau est relu chez Deezer : le contributeur ne fournit qu'un identifiant, jamais un nom.
        var lookup = await deezer.GetTrackAsync(request.DeezerTrackId, ct);
        if (lookup is TrackMetadataLookup.Unavailable)
            return new ProposalPlan(ProposalAction.DeezerUnavailable, playerId, null, null, null);
        if (lookup is not TrackMetadataLookup.Found found)
            return Ignore("not_found_on_deezer");

        var track = found.Track;
        if (await candidates.FindByDeezerIdAsync(track.DeezerTrackId, ct) is { } existing)
            return existing.IsDismissed ? Ignore("dismissed") : new ProposalPlan(ProposalAction.Attach, playerId, track, existing.Id, null);

        if (await candidates.CountToTreatAsync(ct) >= contributions.EffectiveMaxSasToTreat)
            return Ignore("sas_full");

        var filter = await NewTrackFilter.LoadAsync([track.DeezerTrackId], catalogue, candidates, suggestions.CurrentValue.MinRank, ct);
        return filter.Check(track) switch
        {
            NewTrackVerdict.Accepted => new ProposalPlan(ProposalAction.Deposit, playerId, track, null, null),
            var verdict => Ignore(verdict.ToString()),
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
        var track = plan.Track!;
        var candidateId = plan.ExistingCandidateId;
        if (plan.Action == ProposalAction.Deposit)
        {
            var candidate = Candidate.CreateContributed(TrackMapping.ToMetadata(track), now);
            await candidates.AddCandidateAsync(candidate, ct);
            candidateId = candidate.Id;
        }

        await proposals.AddAsync(new CandidateProposal(plan.PlayerId, track.DeezerTrackId, track.Artist, track.Title, candidateId, now), ct);
        CatalogueLog.ProposalRecorded(logger, plan.Action == ProposalAction.Deposit ? "new" : "already_in_sas");
        return receipt;
    }
}
