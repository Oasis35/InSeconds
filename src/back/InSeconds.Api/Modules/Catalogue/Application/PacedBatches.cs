namespace InSeconds.Api.Modules.Catalogue.Application;

/// <summary>
/// La cadence des appels Deezer du Catalogue (piège 16) : les éléments se lisent par lots de <see cref="RefreshOptions.BatchSize"/>, **un lot
/// d'appels en parallèle, puis une pause de <see cref="RefreshOptions.BatchDelay"/> avant le suivant**. Le contrôle des extraits, la relecture
/// à la main, les formes d'onde et les genres d'album passent tous par là : la cadence se règle et se teste à un seul endroit.
/// </summary>
internal static class PacedBatches
{
    /// <summary>
    /// Lit chaque lot d'un coup (<paramref name="lookup"/> pour chaque élément, en parallèle), puis le remet à <paramref name="handle"/>, qui reçoit
    /// les éléments et leurs réponses dans le même ordre. <paramref name="pauseBeforeFirst"/> : la pause précède aussi le premier lot (quand un
    /// appel Deezer vient juste de finir, comme la première série d'albums après le contrôle des morceaux).
    /// </summary>
    public static async Task RunAsync<TItem, TLookup>(
        IReadOnlyList<TItem> items, RefreshOptions settings, TimeProvider time, bool pauseBeforeFirst,
        Func<TItem, CancellationToken, Task<TLookup>> lookup, Func<IReadOnlyList<TItem>, IReadOnlyList<TLookup>, Task> handle, CancellationToken ct)
    {
        var batchSize = Math.Max(1, settings.BatchSize);
        for (var offset = 0; offset < items.Count; offset += batchSize)
        {
            if (offset > 0 || pauseBeforeFirst)
                await Task.Delay(settings.BatchDelay, time, ct);

            var batch = items.Skip(offset).Take(batchSize).ToList();
            var lookups = await Task.WhenAll(batch.Select(item => lookup(item, ct)));
            await handle(batch, lookups);
        }
    }
}
