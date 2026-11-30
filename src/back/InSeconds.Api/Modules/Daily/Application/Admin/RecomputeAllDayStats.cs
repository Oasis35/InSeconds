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
/// Un seul « recalculer tout » à la fois : le deuxième clic (un deuxième onglet, ou un déploiement où deux conteneurs se chevauchent) reçoit un
/// 409 au lieu de refaire le même travail. Un verrou consultatif PostgreSQL de session, pris sur une connexion à part : il tient tant que la
/// connexion est ouverte et tombe tout seul si le processus meurt (même principe que <c>IWaveformLock</c> de Catalogue). L'exactitude ne dépend
/// pas de lui : chaque jour se refait sous son verrou par défi (<see cref="IDailyStore.LockDayStatsAsync"/>).
/// </summary>
public interface IDayStatsRecomputeLock
{
    /// <summary>Prend le verrou s'il est libre, sans attendre. <c>null</c> : un recalcul global est déjà en cours.</summary>
    Task<IAsyncDisposable?> TryAcquireAsync(CancellationToken ct);
}

/// <summary>Le verrou de <see cref="IDayStatsRecomputeLock"/> pris par la route, que <c>Post</c> rend dans un <c>finally</c> (volontairement pas un <c>IDisposable</c> : Wolverine ne doit pas le gérer).</summary>
public sealed class RecomputeLockHandle(IAsyncDisposable held)
{
    public ValueTask ReleaseAsync() => held.DisposeAsync();
}

public static class RecomputeAllDayStatsEndpoint
{
    /// <summary>Prend le verrou (sans attendre) : <c>null</c> si un recalcul global tourne déjà. <see cref="Post"/> le rend, quoi qu'il arrive.</summary>
    public static async Task<RecomputeLockHandle?> LoadAsync(IDayStatsRecomputeLock recomputeLock, CancellationToken ct) =>
        await recomputeLock.TryAcquireAsync(ct) is { } held ? new RecomputeLockHandle(held) : null;

    public static ProblemDetails Validate(RecomputeLockHandle? handle) =>
        handle is null ? DailyProblems.RecomputeInProgress() : WolverineContinue.NoProblems;

    /// <summary>
    /// <c>POST /api/admin/daily/challenges/stats/recompute-all</c> : refait la photo figée de **chaque** jour terminé (J-2 et avant), du plus ancien au
    /// plus récent, comme la tâche de minuit (<see cref="CloseChallengeDayHandler.CloseDaysAsync"/> : même commande <c>CloseChallengeDay</c>, même verrou
    /// par défi) : une transaction par jour, un jour en échec n'arrête pas les suivants (il est rendu dans <c>failed</c>, son ancienne photo reste).
    /// Jamais la veille ni le jour même (piège 18) : la liste s'arrête à <see cref="CloseChallengeDayHandler.LastClosableDay"/>. Sert après un
    /// effacement RGPD, dont les joueurs restent dans les photos jusqu'à leur recalcul. 409 <c>admin.recompute_in_progress</c> si un recalcul global
    /// tourne déjà.
    /// </summary>
    // Pas de transaction Wolverine pour la route : chaque jour a la sienne (la commande CloseChallengeDay), un échec ne défait pas les autres.
    // Le verrou (`handle`) est chargé par LoadAsync : ce n'est pas le corps de la requête (ce POST n'en a pas).
    [NonTransactional]
    [WolverinePost("/api/admin/daily/challenges/stats/recompute-all", OperationId = "recomputeAllDayStats")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public static async Task<RecomputeAllDayStatsResponse> Post(
        [NotBody] RecomputeLockHandle handle,
        IMessageBus bus,
        IDailyStatsQueries stats,
        IGameCalendar calendar,
        ILogger<CloseChallengeDay> logger,
        CancellationToken ct)
    {
        try
        {
            var lastClosable = CloseChallengeDayHandler.LastClosableDay(calendar);
            var days = (await stats.ListChallengeDatesAsync(ct)).Where(d => d <= lastClosable).Order().ToList();

            var (closed, failed) = await CloseChallengeDayHandler.CloseDaysAsync(bus, days, logger, ct);
            DailyLog.AllDayStatsRecomputed(logger, closed.Count, failed.Count);
            return new RecomputeAllDayStatsResponse(closed.Count, failed);
        }
        finally
        {
            await handle.ReleaseAsync();
        }
    }
}
