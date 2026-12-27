using InSeconds.Api.Infrastructure.Time;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Live.Domain;
using InSeconds.Api.Modules.Players.Contracts;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Live.Application;

/// <param name="Trips">Les parties commencées ce jour-là.</param>
/// <param name="Players">Les joueurs différents de ce jour : ils ne s'additionnent pas d'un jour à l'autre.</param>
public sealed record AdminLiveDayResponse(DateOnly Date, int Trips, int Players, int Answers);

/// <param name="Count">Les écoutes ratées, ou les votes « moins souvent ».</param>
/// <param name="Total">Toutes les écoutes, ou tous les votes.</param>
public sealed record AdminLiveTrackResponse(string Artist, string Title, int Count, int Total);

/// <param name="Open">Le live est ouvert (<c>Live:Enabled</c>).</param>
/// <param name="Aboard">Les pseudos des joueurs à bord en ce moment, par ordre alphabétique ; jamais les faux adversaires.</param>
/// <param name="Today">Le jour en cours, encore en train de monter.</param>
/// <param name="Days">Les jours terminés, du premier jour connu à hier, sans trou, du plus ancien au plus récent.</param>
/// <param name="MostMissed">Les morceaux les moins trouvés, depuis toujours ; relus au plus une fois par heure, jamais pendant un morceau.</param>
/// <param name="LeastLiked">Les morceaux que les joueurs veulent entendre moins souvent, depuis toujours.</param>
public sealed record AdminLiveResponse(
    bool Open, IReadOnlyList<string> Aboard, AdminLiveDayResponse Today, IReadOnlyList<AdminLiveDayResponse> Days,
    IReadOnlyList<AdminLiveTrackResponse> MostMissed, IReadOnlyList<AdminLiveTrackResponse> LeastLiked);

public static class GetAdminLiveEndpoint
{
    /// <summary>En dessous, un seul joueur suffirait à faire un « morceau raté ».</summary>
    public const int MinListens = 5;

    public const int MaxTracks = 10;

    /// <summary>
    /// <c>GET /api/admin/live</c> : qui est à bord, ce que le live a donné jour par jour, et les morceaux à regarder de près. **Rien qui désigne le morceau en
    /// cours** : un admin joue aussi (piège 31), les listes viennent donc de <see cref="LiveTrackLists"/>. Répond aussi quand le live est fermé. Lit le train sans le faire avancer.
    /// </summary>
    [WolverineGet("/api/admin/live", OperationId = "getAdminLive")]
    public static async Task<AdminLiveResponse> Get(
        LiveStation station, LiveRules rules, IPlayerDirectory players, ILiveDayStatsStore stats, ILiveTrackQueries tracks, LiveTrackLists lists, ITrackDirectory directory, IGameCalendar calendar, CancellationToken ct)
    {
        var aboard = await players.GetPseudosAsync([.. station.Read((train, now, timings) => train.PresentPlayers(now, timings))], ct);
        var today = calendar.Today;
        var days = (await stats.ListUntilAsync(today, ct)).Select(s => new AdminLiveDayResponse(s.Date, s.Trips, s.Players, s.Answers)).ToList();
        var worst = await lists.GetAsync(tracks, MinListens, MaxTracks, ct);
        var names = await directory.GetAsync([.. worst.MostMissed.Concat(worst.LeastLiked).Select(t => t.TrackId).Distinct()], ct);
        return new AdminLiveResponse(
            rules.Enabled, [.. aboard.Values.Order(StringComparer.OrdinalIgnoreCase)],
            days.Find(d => d.Date == today) ?? new AdminLiveDayResponse(today, 0, 0, 0), [.. days.Where(d => d.Date < today)],
            Named(worst.MostMissed, names), Named(worst.LeastLiked, names));
    }

    private static List<AdminLiveTrackResponse> Named(IReadOnlyList<LiveTrackCount> tracks, IReadOnlyDictionary<int, TrackInfo> names) =>
        [.. tracks.Where(t => names.ContainsKey(t.TrackId)).Select(t => new AdminLiveTrackResponse(names[t.TrackId].Artist, names[t.TrackId].DisplayTitle, t.Count, t.Total))];
}
