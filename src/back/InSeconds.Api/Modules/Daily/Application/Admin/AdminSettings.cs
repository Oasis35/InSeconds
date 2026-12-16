using Wolverine.Attributes;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Daily.Application;

/// <summary>Le cooldown des morceaux tel qu'il s'applique maintenant (#275). La part du pool s'écrit par l'écran Réglages (<c>PUT /api/admin/settings/Daily:TrackCooldownPoolPercent</c>), qui garde le pool.</summary>
/// <param name="TrackCooldownPoolPercent">La part du pool jouable en cooldown (cf. <see cref="DailyOptions.TrackCooldownPoolPercent"/>).</param>
/// <param name="TrackCooldownDays">Les jours de cooldown qui s'en déduisent aujourd'hui : un morceau tiré le jour J redevient tirable à J + jours + 1.</param>
/// <param name="PlayableTrackCount">Les morceaux jouables (non désactivés, extrait disponible), base du calcul.</param>
public sealed record AdminDailySettingsResponse(int TrackCooldownPoolPercent, int TrackCooldownDays, int PlayableTrackCount)
{
    public static AdminDailySettingsResponse From(TrackCooldownState state) => new(state.PoolPercent, state.Days, state.PlayableCount);
}

public static class GetAdminDailySettingsEndpoint
{
    /// <summary>
    /// <c>GET /api/admin/daily/settings</c> : le cooldown en vigueur, calculé sur le pool d'aujourd'hui. Un réglage aberrant en base retombe
    /// sur la valeur par défaut, comme pour le tirage : on montre ce qui s'applique.
    /// </summary>
    [WolverineGet("/api/admin/daily/settings", OperationId = "getAdminDailySettings")]
    public static async Task<AdminDailySettingsResponse> Get(TrackCooldownPolicy cooldown, CancellationToken ct) =>
        AdminDailySettingsResponse.From(await cooldown.CurrentAsync(ct));
}
