using InSeconds.Api.Modules.Catalogue.Application;
using Microsoft.Extensions.Time.Testing;

namespace InSeconds.UnitTests.Catalogue;

/// <summary>La cadence commune des appels Deezer du Catalogue (piège 16) : lots d'appels en parallèle, une pause entre deux lots.</summary>
public class PacedBatchesTests
{
    private static readonly RefreshOptions Settings = new() { BatchSize = 2, BatchDelay = TimeSpan.FromSeconds(1.5) };

    private static async Task<List<string>> RunAsync(int count, bool pauseBeforeFirst)
    {
        var time = new FakeTimeProvider();
        var events = new List<string>();
        var run = PacedBatches.RunAsync(
            Enumerable.Range(1, count).ToList(), Settings, time, pauseBeforeFirst,
            (item, _) => { events.Add($"lookup {item}"); return Task.FromResult(item * 10); },
            (batch, lookups) => { events.Add($"batch [{string.Join(",", batch)}] -> [{string.Join(",", lookups)}]"); return Task.CompletedTask; },
            CancellationToken.None);

        while (!run.IsCompleted)
        {
            await Task.Yield();
            time.Advance(Settings.BatchDelay);
        }

        await run;
        return events;
    }

    [Fact]
    public async Task Les_elements_se_lisent_par_lots_dans_l_ordre_avec_leurs_reponses()
    {
        var events = await RunAsync(5, pauseBeforeFirst: false);

        Assert.Equal(
            ["lookup 1", "lookup 2", "batch [1,2] -> [10,20]", "lookup 3", "lookup 4", "batch [3,4] -> [30,40]", "lookup 5", "batch [5] -> [50]"],
            events);
    }

    [Fact]
    public async Task Aucune_pause_avant_le_premier_lot_sauf_si_demandee()
    {
        var time = new FakeTimeProvider();
        var first = PacedBatches.RunAsync([1], Settings, time, false, (i, _) => Task.FromResult(i), (_, _) => Task.CompletedTask, CancellationToken.None);
        Assert.True(first.IsCompletedSuccessfully);

        var delayed = PacedBatches.RunAsync([1], Settings, time, true, (i, _) => Task.FromResult(i), (_, _) => Task.CompletedTask, CancellationToken.None);
        Assert.False(delayed.IsCompleted);
        time.Advance(Settings.BatchDelay);
        await delayed;
    }

    [Fact]
    public async Task Une_liste_vide_ne_fait_aucun_appel_ni_pause()
    {
        var events = await RunAsync(0, pauseBeforeFirst: true);

        Assert.Empty(events);
    }
}
