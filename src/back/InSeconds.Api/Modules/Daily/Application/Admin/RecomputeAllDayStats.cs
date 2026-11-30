using InSeconds.Api.Infrastructure.Time;
using Microsoft.AspNetCore.Mvc;
using Wolverine;
using Wolverine.Attributes;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Daily.Application;

/// <param name="Recomputed">Les jours dont la photo figée a été refaite.</param>
/// <param name="Failed">Les jours dont le recalcul a échoué : leur photo précédente est intacte, les autres jours sont faits.</param>
public sealed record RecomputeAllDayStatsResponse(int Recomputed, IReadOnlyList<DateOnly> Failed);

/// <summary>
/// Un seul « recalculer tout » à la fois : le deuxième clic (ou un deuxième onglet) reçoit un 409 au lieu de refaire le même travail. Un singleton,
/// donc par instance de l'API (il n'y en a qu'une) ; l'exactitude ne dépend pas de lui, chaque jour se refait sous son verrou consultatif
/// (<see cref="IDailyStore.LockDayStatsAsync"/>). Une prise oubliée (une requête tuée net) expire seule.
/// </summary>
public sealed class DayStatsRecomputeGate(TimeProvider time)
{
    // Très au-dessus de la durée d'un recalcul de plusieurs années de défis.
    private static readonly TimeSpan StaleAfter = TimeSpan.FromMinutes(15);

    private readonly Lock _lock = new();
    private DateTimeOffset? _since;

    public bool TryEnter()
    {
        lock (_lock)
        {
            var now = time.GetUtcNow();
            if (_since is { } since && now - since < StaleAfter)
                return false;
            _since = now;
            return true;
        }
    }

    public void Release()
    {
        lock (_lock)
            _since = null;
    }
}

public static class RecomputeAllDayStatsEndpoint
{
    /// <summary>Prend le verrou de non-recouvrement : <see cref="Post"/> le rend, quoi qu'il arrive.</summary>
    public static ProblemDetails Validate([NotBody] DayStatsRecomputeGate gate) =>
        gate.TryEnter() ? WolverineContinue.NoProblems : DailyProblems.RecomputeInProgress();

    /// <summary>
    /// <c>POST /api/admin/daily/challenges/stats/recompute-all</c> : refait la photo figée de **chaque** jour terminé (J-2 et avant), du plus ancien au
    /// plus récent, comme le recalcul d'un jour (<c>CloseChallengeDay</c>, même verrou par défi) : une transaction par jour, un jour en échec
    /// n'arrête pas les suivants (il est rendu dans <c>failed</c>, son ancienne photo reste). Jamais la veille ni le jour même (piège 18) : la liste
    /// s'arrête à <see cref="CloseChallengeDayHandler.LastClosableDay"/>. Sert après un effacement RGPD, dont les joueurs restent dans les photos
    /// jusqu'à leur recalcul. 409 <c>admin.recompute_in_progress</c> si un recalcul global tourne déjà.
    /// </summary>
    // Pas de transaction Wolverine pour la route : chaque jour a la sienne (la commande CloseChallengeDay), un échec ne défait pas les autres.
    [NonTransactional]
    [WolverinePost("/api/admin/daily/challenges/stats/recompute-all", OperationId = "recomputeAllDayStats")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public static async Task<RecomputeAllDayStatsResponse> Post(
        IMessageBus bus,
        IDailyStatsQueries stats,
        IGameCalendar calendar,
        [NotBody] DayStatsRecomputeGate gate,
        ILogger<CloseChallengeDay> logger,
        CancellationToken ct)
    {
        try
        {
            var lastClosable = CloseChallengeDayHandler.LastClosableDay(calendar);
            var days = (await stats.ListChallengeDatesAsync(ct)).Where(d => d <= lastClosable).Order().ToList();

            var recomputed = 0;
            var failed = new List<DateOnly>();
            foreach (var day in days)
            {
                try
                {
                    if ((await bus.InvokeAsync<CloseDayResult>(new CloseChallengeDay(day), ct)).Outcome == CloseOutcome.Closed)
                        recomputed++;
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    failed.Add(day);
                    DailyLog.CloseDayFailed(logger, ex, day.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture));
                }
            }

            DailyLog.AllDayStatsRecomputed(logger, recomputed, failed.Count);
            return new RecomputeAllDayStatsResponse(recomputed, failed);
        }
        finally
        {
            gate.Release();
        }
    }
}
