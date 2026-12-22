using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Daily.Domain;
using Microsoft.Extensions.Options;

namespace InSeconds.Api.Modules.Daily.Application;

/// <summary>
/// Calcule le cooldown des morceaux **à chaque appel** (#275) : il suit la taille du pool (un ajout ou une désactivation compte dès le
/// tirage suivant) et les réglages relus à chaud (<c>Daily:TrackCooldownPoolPercent</c>, <c>Daily:TracksPerChallenge</c>). Le tirage, la
/// date de déblocage du pool admin et le contrôle nocturne des extraits passent tous par lui (<c>EfTrackUsage</c>).
/// </summary>
public sealed class TrackCooldownPolicy(ITrackDirectory tracks, IOptionsMonitor<DailyOptions> options)
{
    /// <summary>Les jours de cooldown en vigueur (<see cref="TrackCooldown.Days"/>), sur les morceaux jouables d'aujourd'hui.</summary>
    public async Task<int> CurrentDaysAsync(CancellationToken ct)
    {
        var playable = (await tracks.ListPlayableIdsAsync(ct)).Count;
        var current = options.CurrentValue;
        return TrackCooldown.Days(playable, current.EffectiveTrackCooldownPoolPercent, current.EffectiveTracksPerChallenge);
    }
}
