using FluentValidation;
using InSeconds.Api.Infrastructure.Time;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Daily.Domain;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Daily.Application;

// Imposer des morceaux au défi de DEMAIN (jamais un autre jour). Une intention stockée (daily.forced_tracks), relue par la génération de minuit :
// un imposé devenu inéligible d'ici là est remplacé par le tirage (journal 1315), le défi ne tombe jamais pour cela. Aucun historique d'audit.

/// <param name="Date">Demain (jour UTC).</param>
/// <param name="Required">Morceaux d'un défi (le plafond des imposés).</param>
/// <param name="Generated">Le défi de demain existe déjà : plus rien ne s'impose.</param>
/// <param name="TrackIds">Les morceaux imposés pour demain.</param>
/// <param name="ReplacedToday">Morceaux imposés pour aujourd'hui que la génération a remplacés par le tirage.</param>
public sealed record ForcedTracksResponse(DateOnly Date, int Required, bool Generated, IReadOnlyList<int> TrackIds, int ReplacedToday);

public static class GetForcedTracksEndpoint
{
    /// <summary><c>GET /api/admin/daily/forced-tracks</c> : les morceaux imposés pour demain.</summary>
    [WolverineGet("/api/admin/daily/forced-tracks", OperationId = "getForcedTracks")]
    public static async Task<ForcedTracksResponse> Get(IDailyStore store, IOptionsMonitor<DailyOptions> options, IGameCalendar calendar, CancellationToken ct)
    {
        var today = calendar.Today;
        var day = today.AddDays(1);
        var generated = await store.FindChallengeAsync(day, ct) is not null;
        var forced = await store.GetForcedTrackIdsAsync(day, ct);

        var replaced = 0;
        if (await store.FindChallengeAsync(today, ct) is { } challenge)
        {
            var inChallenge = challenge.Tracks.Select(t => t.TrackId).ToHashSet();
            replaced = (await store.GetForcedTrackIdsAsync(today, ct)).Count(id => !inChallenge.Contains(id));
        }

        return new ForcedTracksResponse(day, options.CurrentValue.EffectiveTracksPerChallenge, generated, forced, replaced);
    }
}

/// <param name="TrackIds">Les morceaux imposés pour demain, qui remplacent les précédents (vide : plus aucun).</param>
public sealed record SetForcedTracks(IReadOnlyList<int> TrackIds);

public sealed class SetForcedTracksValidator : AbstractValidator<SetForcedTracks>
{
    public SetForcedTracksValidator()
    {
        RuleFor(x => x.TrackIds).NotNull();
        RuleForEach(x => x.TrackIds).GreaterThan(0);
    }
}

/// <summary>Demain, ce qui est déjà tiré, et les morceaux tirables ce jour-là.</summary>
public sealed record ForcedTracksContext(DateOnly Day, bool Generated, int Required, IReadOnlySet<int> Eligible);

public static class SetForcedTracksEndpoint
{
    /// <summary>
    /// Réserve la génération de demain (la même clé que la génération : un imposé ne s'écrit pas pendant qu'elle lit), puis lit les morceaux
    /// tirables ce jour-là : jouables et hors cooldown (le calcul du tirage, <c>GetTracksInCooldownAsync</c>).
    /// </summary>
    public static async Task<ForcedTracksContext> LoadAsync(
        IDailyStore store, ITrackDirectory tracks, IDailyTrackUsage usage, IOptionsMonitor<DailyOptions> options, IGameCalendar calendar, CancellationToken ct)
    {
        var day = calendar.Today.AddDays(1);
        await store.LockGenerationAsync(day, ct);
        var generated = await store.FindChallengeAsync(day, ct) is not null;
        var inCooldown = await usage.GetTracksInCooldownAsync(day, ct);
        var eligible = (await tracks.ListPlayableIdsAsync(ct)).Where(id => !inCooldown.Contains(id)).ToHashSet();
        return new ForcedTracksContext(day, generated, options.CurrentValue.EffectiveTracksPerChallenge, eligible);
    }

    public static ProblemDetails Validate(SetForcedTracks request, [NotBody] ForcedTracksContext context)
    {
        var ids = request.TrackIds.Distinct().ToList();
        if (context.Generated)
            return DailyProblems.ForcedTracksClosed();
        if (ids.Count > context.Required)
            return DailyProblems.ForcedTracksTooMany(context.Required);
        return ids.All(context.Eligible.Contains) ? WolverineContinue.NoProblems : DailyProblems.ForcedTrackUnavailable();
    }

    /// <summary>
    /// <c>PUT /api/admin/daily/forced-tracks</c> : remplace les morceaux imposés pour demain. 400 <c>daily.forced_tracks_too_many</c>, 409
    /// <c>daily.forced_track_unavailable</c> (cooldown, désactivé, sans extrait ou inconnu) ou <c>daily.forced_tracks_closed</c> (déjà tiré).
    /// </summary>
    [WolverinePut("/api/admin/daily/forced-tracks", OperationId = "setForcedTracks")]
    [EmptyResponse]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public static async Task Put(SetForcedTracks request, [NotBody] ForcedTracksContext context, IDailyStore store, ILogger<SetForcedTracks> logger, CancellationToken ct)
    {
        var ids = request.TrackIds.Distinct().ToList();
        await store.ReplaceForcedTracksAsync(context.Day, ids, ct);
        DailyLog.ForcedTracksSet(logger, context.Day, ids.Count);
    }
}
