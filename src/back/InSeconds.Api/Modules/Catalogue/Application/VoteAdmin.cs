using FluentValidation;
using InSeconds.Api.Infrastructure.Settings;
using InSeconds.Api.Modules.Catalogue.Domain;
using InSeconds.Deezer;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using Wolverine.Attributes;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Catalogue.Application;

// Ce que l'admin règle et fait du vote : l'interrupteur et les seuils, soumettre des candidats du sas au vote ou les en retirer. Les totaux des
// voix sont dans la liste du sas (`ListCandidatesEndpoint`). Les routes `/api/admin*` reçoivent la policy Admin toutes seules.

/// <param name="Enabled">L'interrupteur du vote (<c>Catalogue:Votes:Enabled</c>).</param>
/// <param name="MaxOpen">Le plafond de morceaux soumis au vote en même temps.</param>
/// <param name="MinVotes">Le nombre de voix à partir duquel un résultat est montré.</param>
/// <param name="Open">Les morceaux soumis au vote en ce moment.</param>
public sealed record VotesSettingsResponse(bool Enabled, int MaxOpen, int MinVotes, int Open);

public static class GetVotesSettingsEndpoint
{
    /// <summary><c>GET /api/admin/catalogue/votes/settings</c> : l'interrupteur, le plafond, le minimum de voix et le nombre de morceaux au vote.</summary>
    [WolverineGet("/api/admin/catalogue/votes/settings", OperationId = "getVotesSettings")]
    public static async Task<VotesSettingsResponse> Get(IOptionsMonitor<VoteOptions> options, ICatalogueQueries queries, CancellationToken ct)
    {
        var settings = options.CurrentValue;
        return new VotesSettingsResponse(settings.Enabled, settings.EffectiveMaxOpen, settings.EffectiveMinVotes, await queries.CountOpenVotesAsync(ct));
    }
}

public sealed record UpdateVotesSettings(bool Enabled, int MaxOpen, int MinVotes);

public sealed class UpdateVotesSettingsValidator : AbstractValidator<UpdateVotesSettings>
{
    public const int MaxOpenLimit = 200;
    public const int MinVotesLimit = 50;

    public UpdateVotesSettingsValidator()
    {
        RuleFor(x => x.MaxOpen).InclusiveBetween(1, MaxOpenLimit);
        RuleFor(x => x.MinVotes).InclusiveBetween(1, MinVotesLimit);
    }
}

public sealed record VotesSwitchResponse(bool Enabled, int MaxOpen, int MinVotes);

public static class UpdateVotesSettingsEndpoint
{
    /// <summary>
    /// <c>PUT /api/admin/catalogue/votes/settings</c> <c>{ enabled, maxOpen, minVotes }</c> : l'interrupteur, le plafond (1 à 200) et le minimum de
    /// voix (1 à 50). Pris en compte tout de suite. **Non transactionnelle** : l'écriture recharge la source des réglages, qui doit voir la ligne
    /// déjà enregistrée. Baisser le plafond ne retire aucun morceau du vote : il bloque seulement les nouvelles soumissions.
    /// </summary>
    [NonTransactional]
    [WolverinePut("/api/admin/catalogue/votes/settings", OperationId = "updateVotesSettings")]
    public static async Task<VotesSwitchResponse> Put(UpdateVotesSettings request, [NotBody] SettingsStore settings, CancellationToken ct)
    {
        await settings.SetAsync($"{VoteOptions.Section}:{nameof(VoteOptions.Enabled)}", request.Enabled, ct);
        await settings.SetAsync($"{VoteOptions.Section}:{nameof(VoteOptions.MaxOpen)}", request.MaxOpen, ct);
        await settings.SetAsync($"{VoteOptions.Section}:{nameof(VoteOptions.MinVotes)}", request.MinVotes, ct);
        return new VotesSwitchResponse(request.Enabled, request.MaxOpen, request.MinVotes);
    }
}

/// <param name="Open">Vrai : les soumettre au vote ; faux : les en retirer (leurs voix sont gardées).</param>
public sealed record SubmitCandidatesToVote(IReadOnlyList<int> CandidateIds, bool Open);

/// <param name="Changed">Les candidats dont l'état a changé (soumis, ou retirés).</param>
/// <param name="Skipped">Les autres : déjà dans l'état voulu, inconnus, pas lus, sans extrait, écartés, en cours d'ajout, déjà au pool, ou refusés par le plafond.</param>
public sealed record SubmitCandidatesToVoteResult(int Changed, int Skipped);

public sealed class SubmitCandidatesToVoteValidator : AbstractValidator<SubmitCandidatesToVote>
{
    public SubmitCandidatesToVoteValidator()
    {
        RuleFor(x => x.CandidateIds).NotEmpty().Must(i => i is null || i.Count <= Candidate.MaxImport)
            .WithMessage($"Au plus {Candidate.MaxImport} candidats à la fois.");
    }
}

/// <summary>Ce que la soumission a chargé : les candidats, ceux qui sont déjà au pool, et le nombre de morceaux déjà au vote.</summary>
public sealed record VoteSubmissionPlan(IReadOnlyList<Candidate> Candidates, IReadOnlySet<long> InPool, int OpenCount);

public static class SubmitCandidatesToVoteEndpoint
{
    public static async Task<VoteSubmissionPlan> LoadAsync(
        SubmitCandidatesToVote request, ICandidateStore candidates, ICatalogueStore catalogue, ICatalogueQueries queries, CancellationToken ct)
    {
        var found = await candidates.FindCandidatesAsync(request.CandidateIds.Distinct().ToList(), ct);
        return new VoteSubmissionPlan(found, await catalogue.DeezerIdsInPoolAsync([.. found.Select(c => c.DeezerTrackId)], ct), await queries.CountOpenVotesAsync(ct));
    }

    /// <summary>
    /// <c>PUT /api/admin/catalogue/candidates/vote</c> <c>{ candidateIds, open }</c> : soumet ces candidats au vote des contributeurs, ou les en retire
    /// (leurs voix restent, une remise au vote les retrouve). Soumis : seulement les candidats lus, avec un extrait, ni écartés, ni en cours
    /// d'ajout, ni déjà au pool, tant que le plafond <c>Catalogue:Votes:MaxOpen</c> n'est pas atteint (dans l'ordre demandé : les derniers sont
    /// refusés). Marche aussi l'interrupteur fermé, pour préparer. Retirés : tout candidat au vote. Le décompte distingue ce qui a changé de ce
    /// qui a été ignoré.
    /// </summary>
    [WolverinePut("/api/admin/catalogue/candidates/vote", OperationId = "submitCandidatesToVote")]
    public static SubmitCandidatesToVoteResult Put(
        SubmitCandidatesToVote request, [NotBody] VoteSubmissionPlan plan, IOptionsMonitor<VoteOptions> options, TimeProvider time)
    {
        var now = time.GetUtcNow();
        var changed = 0;
        var open = plan.OpenCount;
        var max = options.CurrentValue.EffectiveMaxOpen;
        // L'ordre demandé décide de ceux que le plafond laisse passer.
        foreach (var candidate in request.CandidateIds.Distinct().Select(id => plan.Candidates.FirstOrDefault(c => c.Id == id)).OfType<Candidate>())
        {
            if (!request.Open)
            {
                if (!candidate.IsInVote)
                    continue;
                candidate.CloseVote();
                changed++;
            }
            else if (!candidate.IsInVote && open < max && candidate.CanBeVotedOn(now) && !plan.InPool.Contains(candidate.DeezerTrackId))
            {
                candidate.OpenVote(now);
                open++;
                changed++;
            }
        }

        return new SubmitCandidatesToVoteResult(changed, request.CandidateIds.Distinct().Count() - changed);
    }
}

public sealed record SendTrackToVote(long DeezerTrackId);

public sealed class SendTrackToVoteValidator : AbstractValidator<SendTrackToVote>
{
    public SendTrackToVoteValidator() => RuleFor(x => x.DeezerTrackId).GreaterThan(0);
}

/// <param name="Created">Vrai : le morceau n'était pas au sas, il y est déposé ; faux : il y attendait déjà.</param>
public sealed record SendTrackToVoteResult(bool Created);

/// <summary>Ce que l'envoi a chargé : le morceau au pool, le candidat déjà là (suivi), le morceau relu chez Deezer s'il faut le déposer, et les morceaux déjà au vote.</summary>
public sealed record SendToVotePlan(bool InPool, Candidate? Existing, TrackMetadataLookup? Lookup, int OpenCount);

public static class SendTrackToVoteEndpoint
{
    public static async Task<SendToVotePlan> LoadAsync(
        SendTrackToVote request, ICatalogueStore catalogue, ICandidateStore candidates, ITrackMetadataSource deezer, ICatalogueQueries queries, CancellationToken ct)
    {
        var open = await queries.CountOpenVotesAsync(ct);
        if (await catalogue.DeezerIdsInPoolAsync([request.DeezerTrackId], ct) is { Count: > 0 })
            return new SendToVotePlan(true, null, null, open);

        var known = await candidates.FindByDeezerIdAsync(request.DeezerTrackId, ct);
        if (known is not null)
            return new SendToVotePlan(false, await candidates.FindCandidateAsync(known.Id, ct), null, open);

        // Le morceau est relu chez Deezer : l'admin ne fournit qu'un identifiant, jamais un nom.
        return new SendToVotePlan(false, null, await deezer.GetTrackAsync(request.DeezerTrackId, ct), open);
    }

    /// <summary>
    /// Déjà au pool : 409. Déjà au vote : succès, même au plafond (rien à ouvrir). Sinon d'abord ce qui tient au morceau (extrait, Deezer), puis le
    /// plafond : l'admin apprend ce qu'il faut changer sur ce morceau avant de vider le vote.
    /// </summary>
    public static ProblemDetails Validate(SendToVotePlan plan, IOptionsMonitor<VoteOptions> options, TimeProvider time)
    {
        if (plan.InPool)
            return CatalogueProblems.DuplicateDeezerId();
        if (plan.Existing is { IsInVote: true })
            return WolverineContinue.NoProblems;
        if (ProblemOfTrack(plan, time) is { } problem)
            return problem;
        return plan.OpenCount >= options.CurrentValue.EffectiveMaxOpen ? CatalogueProblems.VoteCapReached() : WolverineContinue.NoProblems;
    }

    private static ProblemDetails? ProblemOfTrack(SendToVotePlan plan, TimeProvider time) => plan switch
    {
        { Existing: { } candidate } when candidate.Status != CandidateStatus.Ready || candidate.PreviewStatus != PreviewStatus.Available => CatalogueProblems.CandidatePreviewMissing(),
        { Existing: { } candidate } when candidate.IsAdding(time.GetUtcNow()) => CatalogueProblems.DuplicateDeezerId(),
        { Existing: not null } => null,
        { Lookup: TrackMetadataLookup.Unavailable } => CatalogueProblems.DeezerUnavailable(),
        { Lookup: TrackMetadataLookup.Found { Track.PreviewUrl: null or "" } } => CatalogueProblems.CandidatePreviewMissing(),
        { Lookup: TrackMetadataLookup.Found } => null,
        _ => CatalogueProblems.NotFoundOnDeezer(),
    };

    /// <summary>
    /// <c>POST /api/admin/catalogue/candidates/send-to-vote</c> <c>{ deezerTrackId }</c> : depuis la recherche Deezer des Morceaux, envoie un
    /// morceau au vote des contributeurs. Le morceau est relu chez Deezer et déposé au sas (origine manuelle, déjà lu) s'il n'y est pas ; un
    /// candidat écarté est remis dans la liste (l'admin le choisit à la main), puis le vote est ouvert. Un morceau déjà au vote répond comme un succès
    /// (idempotent ; deux envois simultanés d'un morceau neuf : le second échoue, l'admin relance, cas assumé pour un outil d'admin). Marche aussi l'interrupteur « Votes » fermé, pour préparer. 409 <c>catalogue.duplicate_deezer_id</c> si le morceau est déjà au pool
    /// (ou en cours d'ajout), 409 <c>catalogue.vote_cap_reached</c> au plafond, 422 <c>catalogue.not_found_on_deezer</c> ou
    /// <c>catalogue.candidate_preview_missing</c> (rien à écouter), 503 <c>catalogue.deezer_unavailable</c>.
    /// </summary>
    [WolverinePost("/api/admin/catalogue/candidates/send-to-vote", OperationId = "sendTrackToVote")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status503ServiceUnavailable)]
    public static async Task<SendTrackToVoteResult> Post(
        SendTrackToVote request, [NotBody] SendToVotePlan plan, ICandidateStore candidates, TimeProvider time, CancellationToken ct)
    {
        var now = time.GetUtcNow();
        if (plan.Existing is { } existing)
        {
            existing.SetDismissed(false, now);
            existing.OpenVote(now);
            return new SendTrackToVoteResult(false);
        }

        var candidate = Candidate.CreateManualRead(TrackMapping.ToMetadata(((TrackMetadataLookup.Found)plan.Lookup!).Track), now);
        candidate.OpenVote(now);
        await candidates.AddCandidateAsync(candidate, ct);
        return new SendTrackToVoteResult(true);
    }
}
