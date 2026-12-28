using InSeconds.Api.Infrastructure.Time;
using InSeconds.Api.Modules.Playlists.Domain;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Playlists.Application;

/// <param name="Started">Les parties commencées ce jour-là.</param>
/// <param name="Finished">Les parties terminées ce jour-là, quel que soit le jour où elles ont commencé.</param>
/// <param name="Players">Les joueurs différents de ce jour : ils ne s'additionnent pas d'un jour à l'autre.</param>
/// <param name="Created">Les défis créés, nouveaux tirages compris.</param>
public sealed record AdminPlaylistDayResponse(DateOnly Date, int Started, int Finished, int Players, int Created);

/// <param name="Today">Le jour en cours, encore en train de monter.</param>
/// <param name="Days">Les jours terminés, du premier jour connu à hier, sans trou, du plus ancien au plus récent.</param>
public sealed record AdminPlaylistActivityResponse(AdminPlaylistDayResponse Today, IReadOnlyList<AdminPlaylistDayResponse> Days);

public static class GetAdminPlaylistActivityEndpoint
{
    /// <summary><c>GET /api/admin/playlists/activity</c> : ce que les défis sur playlist ont donné jour par jour, aujourd'hui compris. Des totaux seulement, aucun joueur.</summary>
    [WolverineGet("/api/admin/playlists/activity", OperationId = "getAdminPlaylistActivity")]
    public static async Task<AdminPlaylistActivityResponse> Get(IPlaylistDayStatsStore stats, IGameCalendar calendar, CancellationToken ct)
    {
        var today = calendar.Today;
        var days = (await stats.ListUntilAsync(today, ct)).Select(s => new AdminPlaylistDayResponse(s.Date, s.SessionsStarted, s.SessionsFinished, s.Players, s.ChallengesCreated)).ToList();
        return new AdminPlaylistActivityResponse(days.Find(d => d.Date == today) ?? new AdminPlaylistDayResponse(today, 0, 0, 0, 0), [.. days.Where(d => d.Date < today)]);
    }
}
