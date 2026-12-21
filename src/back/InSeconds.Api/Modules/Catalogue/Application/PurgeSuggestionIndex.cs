using Hangfire;
using InSeconds.Api.Infrastructure.Jobs;
using InSeconds.Api.Modules.Catalogue.Domain;
using Microsoft.Extensions.Options;
using Wolverine;

namespace InSeconds.Api.Modules.Catalogue.Application;

/// <summary>Supprime de l'index les morceaux que Deezer n'a plus renvoyés depuis la durée de conservation, puis les plus anciens au-delà du plafond.</summary>
public sealed record PurgeSuggestionIndex;

public static class PurgeSuggestionIndexHandler
{
    public static async Task<SuggestionPurgeResult> Handle(
        PurgeSuggestionIndex command, ISuggestionIndex index, IOptionsMonitor<SuggestionIndexOptions> options, ILogger<PurgeSuggestionIndex> logger, CancellationToken ct)
    {
        var settings = options.CurrentValue;
        var result = await index.PurgeAsync(settings.EffectiveRetentionDays, settings.EffectiveMaxEntries, ct);
        CatalogueLog.SuggestionIndexPurged(logger, result.Expired, result.Overflow);
        return result;
    }
}

/// <summary>Supprime les remplacements d'extraits actifs que plus aucun mode ne lit depuis <c>Catalogue:Substitution:DormantDays</c> ; un couple refusé est toujours gardé.</summary>
public sealed record PurgeDormantSubstitutions;

public static class PurgeDormantSubstitutionsHandler
{
    public static async Task<int> Handle(
        PurgeDormantSubstitutions command, ISubstitutionStore store, IOptionsMonitor<SubstitutionOptions> options, TimeProvider time, ILogger<PurgeDormantSubstitutions> logger, CancellationToken ct)
    {
        // Réglage fermé : aucun mode ne lit (donc ne rafraîchit `last_read_at`), la purge attendrait 90 jours pour effacer des lignes que rien n'a pu lire.
        if (!options.CurrentValue.Enabled)
            return 0;

        var purged = await store.PurgeDormantAsync(time.GetUtcNow().AddDays(-options.CurrentValue.EffectiveDormantDays), ct);
        CatalogueLog.SubstitutionsPurged(logger, purged);
        return purged;
    }
}

/// <summary>
/// Tâche <c>catalogue-purge-suggestion-index</c>, chaque nuit à 3 h 30 UTC : la purge de l'index local des suggestions, par la durée puis par le
/// plafond, puis celle des remplacements d'extraits dormants (une commande par étape). En échec, la tâche échoue et se retente (Hangfire, puis le soir suivant). Pas de signal healthchecks.io : un index
/// qui n'est pas purgé une nuit ne casse rien.
/// </summary>
public sealed class PurgeSuggestionIndexJob(IMessageBus bus) : IScheduledJob
{
    public const string Id = "catalogue-purge-suggestion-index";
    public const string DefaultCron = "30 3 * * *";

    [DisableConcurrentExecution(timeoutInSeconds: 600)]
    [AutomaticRetry(Attempts = 3)]
    public async Task<object?> RunAsync(CancellationToken cancellationToken)
    {
        var result = await bus.InvokeAsync<SuggestionPurgeResult>(new PurgeSuggestionIndex(), cancellationToken);
        // Un dictionnaire : Hangfire n'écrit pas les propriétés à zéro d'un objet.
        var dormant = await bus.InvokeAsync<int>(new PurgeDormantSubstitutions(), cancellationToken);
        return new Dictionary<string, object?> { ["expired"] = result.Expired, ["overflow"] = result.Overflow, ["dormantSubstitutions"] = dormant };
    }
}
