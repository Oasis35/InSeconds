using InSeconds.Api.Modules.Players.Contracts;

namespace InSeconds.Api.Modules.Players.Application;

/// <summary>Les accès ouverts par les modules (<see cref="IPlayerFeatures"/>), réunis.</summary>
public sealed class PlayerFeatures(IEnumerable<IPlayerFeatures> features)
{
    public async Task<PlayerMeResponse> AddToAsync(PlayerMeResponse me, CancellationToken ct)
    {
        if (me.IsGuest)
            return me;
        var keys = new List<string>(me.Permissions);
        foreach (var feature in features)
            keys.AddRange(await feature.GrantedAsync(me.PlayerId, ct));
        return me with { Permissions = keys };
    }
}
