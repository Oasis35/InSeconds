using InSeconds.Api.Modules.Live.Domain;

namespace InSeconds.Api.Modules.Live.Application;

/// <summary>
/// Les morceaux à regarder de près, dans l'état de leur dernière lecture : **jamais relus pendant un morceau**, et au plus toutes les <see cref="RefreshEvery"/>. Les totaux
/// bougent dès qu'un joueur répond ou vote : les suivre en direct désignerait le morceau en cours à un admin qui joue (piège 31), et le vote d'un joueur seul à bord.
/// </summary>
public sealed class LiveTrackLists(LiveStation station, TimeProvider time)
{
    public static readonly TimeSpan RefreshEvery = TimeSpan.FromHours(1);

    private volatile Lists _last = new(DateTimeOffset.MinValue, [], []);

    /// <param name="MostMissed">Les moins trouvés ; vide tant qu'un redémarrage n'a pas été suivi d'une pause entre deux morceaux.</param>
    public sealed record Lists(DateTimeOffset ReadAt, IReadOnlyList<LiveTrackCount> MostMissed, IReadOnlyList<LiveTrackCount> LeastLiked);

    public async Task<Lists> GetAsync(ILiveTrackQueries tracks, int atLeast, int limit, CancellationToken ct)
    {
        var now = time.GetUtcNow();
        if (now - _last.ReadAt < RefreshEvery || Playing)
            return _last;
        var fresh = new Lists(now, await tracks.ListMostMissedAsync(atLeast, limit, ct), await tracks.ListLeastLikedAsync(limit, ct));
        // Un morceau a pu partir pendant la lecture : elle attendra la prochaine pause.
        if (!Playing)
            _last = fresh;
        return _last;
    }

    private bool Playing => station.Read((train, _, _) => train.Phase == LivePhase.Playing);
}
