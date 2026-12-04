using FluentValidation;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Catalogue.Domain;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Deezer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using Wolverine.Attributes;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Catalogue.Application;

// Le vote des contributeurs (droit `catalogue.contribute`) : l'admin soumet des candidats du sas au vote, les contributeurs écoutent et disent
// « oui », « non » ou « je ne connais pas ». Les voix ne servent qu'à éclairer l'admin, qui garde seul la décision : voter n'ajoute rien au pool.
// Un contributeur ne voit jamais les voix des autres (ni total, ni pseudo), seulement la sienne.

/// <summary>Réglages du vote, relus à chaud (<c>Catalogue:Votes:*</c>).</summary>
public sealed class VoteOptions
{
    public const string Section = "Catalogue:Votes";

    public const int DefaultMaxOpen = 20;

    public const int DefaultMinVotes = 3;

    /// <summary>
    /// Interrupteur, **ouvert par défaut** et indépendant de celui des propositions (<c>Catalogue:Contributions:Enabled</c>) : fermé, la liste à voter
    /// est vide et toute voix est refusée comme celle d'un candidat qui n'est plus au vote.
    /// </summary>
    public bool Enabled { get; set; } = true;

    /// <summary>Le plafond de candidats soumis au vote en même temps : l'admin n'en ouvre pas plus, les contributeurs ne sont pas noyés.</summary>
    public int MaxOpen { get; set; } = DefaultMaxOpen;

    public int EffectiveMaxOpen => MaxOpen > 0 ? MaxOpen : DefaultMaxOpen;

    /// <summary>Le nombre de voix à partir duquel l'écran de l'admin montre un résultat (en dessous : trop peu de voix pour conclure).</summary>
    public int MinVotes { get; set; } = DefaultMinVotes;

    public int EffectiveMinVotes => MinVotes > 0 ? MinVotes : DefaultMinVotes;
}

/// <summary>Les noms des choix dans l'API et leur correspondance avec <see cref="VoteChoice"/>.</summary>
public static class VoteChoices
{
    public const string Yes = "yes";
    public const string No = "no";
    public const string Unknown = "unknown";

    /// <summary>Le nom d'un choix dans l'API ; vide si le joueur n'a pas voté.</summary>
    public static string? Name(VoteChoice? choice) => choice switch
    {
        VoteChoice.Yes => Yes,
        VoteChoice.No => No,
        VoteChoice.DoesNotKnow => Unknown,
        _ => null,
    };

    public static bool TryParse(string? name, out VoteChoice choice)
    {
        switch (name)
        {
            case Yes:
                choice = VoteChoice.Yes;
                return true;
            case No:
                choice = VoteChoice.No;
                return true;
            case Unknown:
                choice = VoteChoice.DoesNotKnow;
                return true;
            default:
                choice = default;
                return false;
        }
    }
}

internal static class VoteRules
{
    /// <summary>Le candidat est à voter : soumis, lisible (lu, avec extrait), ni écarté, ni en cours d'ajout, ni déjà au pool.</summary>
    public static bool IsVotable(Candidate? candidate, bool inPool, DateTimeOffset now) =>
        candidate is { IsInVote: true } && candidate.CanBeVotedOn(now) && !inPool;
}

/// <summary>Ce que la liste à voter a chargé : le droit du joueur, l'interrupteur, et les candidats.</summary>
public sealed record VoteListLookup(bool Allowed, IReadOnlyList<VoteItem> Items);

public static class ListVotesEndpoint
{
    public static async Task<VoteListLookup> LoadAsync(
        ICurrentPlayer current, IPlayerPermissions permissions, IOptionsMonitor<VoteOptions> options, ICatalogueQueries queries, CancellationToken ct)
    {
        if (!await ContributorAccess.IsContributorAsync(current, permissions, ct))
            return new VoteListLookup(false, []);
        return new VoteListLookup(true, options.CurrentValue.Enabled ? await queries.ListVotableAsync(current.PlayerId!.Value, ct) : []);
    }

    public static ProblemDetails Validate(VoteListLookup lookup) => lookup.Allowed ? WolverineContinue.NoProblems : CatalogueProblems.NotContributor();

    /// <summary>
    /// <c>GET /api/catalogue/contrib/votes</c> : les morceaux soumis au vote, dans l'ordre de soumission, chacun avec la voix du joueur (vide s'il n'a
    /// pas voté). Jamais un total de voix, une pochette ni de quoi savoir si un morceau est au pool : un morceau écarté, ajouté ou retiré du vote
    /// disparaît simplement. Interrupteur fermé : liste vide. 401 sans identité, 403 <c>catalogue.not_contributor</c> sans le droit.
    /// </summary>
    [Authorize]
    [WolverineGet("/api/catalogue/contrib/votes", OperationId = "contribListVotes")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    public static IReadOnlyList<VoteItem> Get([NotBody] VoteListLookup lookup) => lookup.Items;
}

/// <param name="ToVote">Les morceaux soumis au vote que le joueur n'a pas encore votés.</param>
public sealed record VoteCountResponse(int ToVote);

public static class CountVotesEndpoint
{
    public static async Task<VoteCountLookup> LoadAsync(
        ICurrentPlayer current, IPlayerPermissions permissions, IOptionsMonitor<VoteOptions> options, ICatalogueQueries queries, CancellationToken ct)
    {
        if (!await ContributorAccess.IsContributorAsync(current, permissions, ct))
            return new VoteCountLookup(false, 0);
        return new VoteCountLookup(true, options.CurrentValue.Enabled ? await queries.CountToVoteAsync(current.PlayerId!.Value, ct) : 0);
    }

    public static ProblemDetails Validate(VoteCountLookup lookup) => lookup.Allowed ? WolverineContinue.NoProblems : CatalogueProblems.NotContributor();

    /// <summary>
    /// <c>GET /api/catalogue/contrib/votes/count</c> : combien de morceaux attendent la voix du joueur (la pastille « À voter »). 401 sans
    /// identité, 403 <c>catalogue.not_contributor</c> sans le droit.
    /// </summary>
    [Authorize]
    [WolverineGet("/api/catalogue/contrib/votes/count", OperationId = "contribCountVotes")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    public static VoteCountResponse Get([NotBody] VoteCountLookup lookup) => new(lookup.ToVote);
}

public sealed record VoteCountLookup(bool Allowed, int ToVote);

/// <param name="Choice"><c>yes</c>, <c>no</c> ou <c>unknown</c>.</param>
public sealed record CastVote(string Choice);

public sealed class CastVoteValidator : AbstractValidator<CastVote>
{
    public CastVoteValidator() =>
        RuleFor(x => x.Choice).Must(c => VoteChoices.TryParse(c, out _)).WithMessage("Le choix est yes, no ou unknown.");
}

/// <summary>Ce que le vote a chargé : le droit du joueur, et le candidat s'il est bien à voter.</summary>
public sealed record VotePlan(bool Allowed, Guid PlayerId, Candidate? Candidate);

public static class CastVoteEndpoint
{
    public static async Task<VotePlan> LoadAsync(
        int candidateId, ICurrentPlayer current, IPlayerPermissions permissions, IOptionsMonitor<VoteOptions> options, ICandidateStore candidates,
        ICatalogueStore catalogue, TimeProvider time, CancellationToken ct)
    {
        if (!await ContributorAccess.IsContributorAsync(current, permissions, ct))
            return new VotePlan(false, Guid.Empty, null);
        var playerId = current.PlayerId!.Value;
        if (!options.CurrentValue.Enabled)
            return new VotePlan(true, playerId, null);
        var candidate = await candidates.FindCandidateAsync(candidateId, ct);
        var inPool = candidate is not null && (await catalogue.DeezerIdsInPoolAsync([candidate.DeezerTrackId], ct)).Contains(candidate.DeezerTrackId);
        return new VotePlan(true, playerId, VoteRules.IsVotable(candidate, inPool, time.GetUtcNow()) ? candidate : null);
    }

    public static ProblemDetails Validate(VotePlan plan) => plan switch
    {
        { Allowed: false } => CatalogueProblems.NotContributor(),
        { Candidate: null } => CatalogueProblems.CandidateNotFound(),
        _ => WolverineContinue.NoProblems,
    };

    /// <summary>
    /// <c>PUT /api/catalogue/contrib/votes/{candidateId}</c> <c>{ choice }</c> : donne sa voix (<c>yes</c>, <c>no</c> ou <c>unknown</c>) sur un morceau
    /// soumis au vote, ou la remplace (idempotent : la même voix redonnée ne change rien, deux voix simultanées du même compte se suivent, la
    /// dernière gagne). 204. 403 <c>catalogue.not_contributor</c> sans le droit ; 404 <c>catalogue.candidate_not_found</c> pour un morceau qui n'est
    /// pas (ou plus) au vote, **quelle qu'en soit la raison** (inconnu, retiré du vote, écarté, ajouté, déjà au pool, interrupteur fermé) : le
    /// contributeur n'apprend rien du pool (piège 54). Le vote n'ajoute rien au pool : l'admin décide seul.
    /// </summary>
    [Authorize]
    [WolverinePut("/api/catalogue/contrib/votes/{candidateId}", OperationId = "contribCastVote")]
    [EmptyResponse]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public static async Task Put(
        int candidateId, CastVote request, [NotBody] VotePlan plan, ICandidateVoteStore votes, TimeProvider time, ILogger<CastVote> logger,
        CancellationToken ct)
    {
        _ = VoteChoices.TryParse(request.Choice, out var choice);
        var candidate = plan.Candidate!;
        var now = time.GetUtcNow();

        // Deux voix simultanées du même compte passent l'une après l'autre : la voix et l'historique se cherchent après le verrou.
        await votes.LockPlayerAsync(plan.PlayerId, ct);
        var vote = await votes.FindVoteAsync(candidate.Id, plan.PlayerId, ct);
        if (vote is null)
            await votes.AddVoteAsync(new CandidateVote(candidate.Id, plan.PlayerId, choice, now), ct);
        else
            vote.Change(choice, now);

        var history = await votes.FindHistoryAsync(plan.PlayerId, candidate.DeezerTrackId, ct);
        if (history is null)
            await votes.AddHistoryAsync(new CandidateVoteHistory(plan.PlayerId, candidate.DeezerTrackId, candidate.Artist ?? string.Empty, candidate.Title ?? string.Empty, choice, now), ct);
        else
        {
            history.ChangeChoice(choice);
            // Le morceau est au vote : une décision ancienne (écarté puis revenu au sas) ne vaut plus.
            history.Decide(ProposalOutcome.Pending, now);
        }

        CatalogueLog.VoteRecorded(logger, vote is null ? "new" : "changed");
    }
}

/// <summary>Ce que l'écoute d'un morceau à voter a trouvé : le droit, le candidat s'il est à voter, et la réponse de Deezer pour son extrait.</summary>
public sealed record VotePreviewLookup(bool Allowed, bool Votable, PreviewLookup? Preview);

public static class GetVotePreviewEndpoint
{
    public static async Task<VotePreviewLookup> LoadAsync(
        int candidateId, ICurrentPlayer current, IPlayerPermissions permissions, IOptionsMonitor<VoteOptions> options, ICandidateStore candidates,
        ICatalogueStore catalogue, IPreviewProvider previews, TimeProvider time, CancellationToken ct)
    {
        if (!await ContributorAccess.IsContributorAsync(current, permissions, ct))
            return new VotePreviewLookup(false, false, null);
        if (!options.CurrentValue.Enabled)
            return new VotePreviewLookup(true, false, null);
        var candidate = await candidates.FindCandidateAsync(candidateId, ct);
        var inPool = candidate is not null && (await catalogue.DeezerIdsInPoolAsync([candidate.DeezerTrackId], ct)).Contains(candidate.DeezerTrackId);
        if (!VoteRules.IsVotable(candidate, inPool, time.GetUtcNow()))
            return new VotePreviewLookup(true, false, null);
        return new VotePreviewLookup(true, true, await previews.GetPreviewAsync(candidate!.DeezerTrackId, ct));
    }

    public static ProblemDetails Validate(VotePreviewLookup lookup) => lookup switch
    {
        { Allowed: false } => CatalogueProblems.NotContributor(),
        { Votable: false } => CatalogueProblems.CandidateNotFound(),
        { Preview: PreviewLookup.Unavailable } => CatalogueProblems.DeezerUnavailable(),
        // Sans extrait chez Deezer depuis la lecture : le morceau n'est plus à voter pour le contributeur (rien à écouter).
        { Preview: PreviewLookup.Missing } => CatalogueProblems.CandidateNotFound(),
        _ => WolverineContinue.NoProblems,
    };

    /// <summary>
    /// <c>GET /api/catalogue/contrib/votes/{candidateId}/preview</c> : une adresse d'extrait neuve pour écouter un morceau à voter (demandée à Deezer à
    /// chaque clic, car elle expire au bout de 15 min, piège 14). 403 <c>catalogue.not_contributor</c> sans le droit ; 404
    /// <c>catalogue.candidate_not_found</c> si le morceau n'est pas à voter (ou n'a plus d'extrait) ; 503 si Deezer ne répond pas.
    /// </summary>
    [Authorize]
    [WolverineGet("/api/catalogue/contrib/votes/{candidateId}/preview", OperationId = "contribVotePreview")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status503ServiceUnavailable)]
    public static CandidatePreview Get([NotBody] VotePreviewLookup lookup) => new(((PreviewLookup.Found)lookup.Preview!).Url);
}
