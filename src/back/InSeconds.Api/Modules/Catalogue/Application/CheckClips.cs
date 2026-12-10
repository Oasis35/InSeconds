using Hangfire;
using InSeconds.Api.Infrastructure.Jobs;
using InSeconds.Api.Modules.Catalogue.Domain;
using InSeconds.YouTube;
using Microsoft.Extensions.Options;
using Wolverine;
using Wolverine.ErrorHandling;
using Wolverine.Attributes;

namespace InSeconds.Api.Modules.Catalogue.Application;

// La vérification hebdomadaire des identifiants de clips : un clip noté peut être retiré ou rendu privé chez YouTube. Un seul videos.list (le client coupe
// lui-même par 50, tout ou rien) lit les clips pas vérifiés depuis CheckIntervalDays : ceux qui reviennent gardent leur identifiant et une date de
// vérification neuve, ceux qui manquent à la réponse sont effacés (le candidat est de nouveau cherché). Une panne ou un quota épuisé ne change rien
// (piège 16). La porte du quota de recherche n'est pas touchée : videos.list est un autre appel, et rien ne dit que le seau est le même.
// Jamais l'identifiant d'une vidéo dans un journal (piège 56).

/// <summary>Lance une vérification des clips notés (tâche <c>catalogue-check-clips</c>, <c>/jobs</c>).</summary>
public sealed record CheckClips;

/// <summary>Compte rendu d'une vérification, lu par <c>/jobs</c>.</summary>
/// <param name="Enabled">Faux : interrupteur fermé ou clé absente, rien n'a été lu.</param>
/// <param name="Checked">Clips lus chez YouTube.</param>
/// <param name="StillThere">Clips toujours en ligne.</param>
/// <param name="Gone">Clips disparus (identifiant effacé, candidat cherché de nouveau).</param>
/// <param name="QuotaExhausted">Vrai : YouTube a répondu « quota épuisé », rien n'a changé.</param>
/// <param name="Unavailable">Vrai : YouTube n'a pas répondu, rien n'a changé.</param>
public sealed record CheckClipsReport(bool Enabled, int Checked, int StillThere, int Gone, bool QuotaExhausted, bool Unavailable)
{
    public static CheckClipsReport Disabled => new(false, 0, 0, 0, false, false);

    /// <summary>Un dictionnaire plutôt que le record : Hangfire n'écrit pas les propriétés à zéro.</summary>
    public Dictionary<string, int> ToReport() => new()
    {
        ["enabled"] = Enabled ? 1 : 0,
        ["checked"] = Checked,
        ["stillThere"] = StillThere,
        ["gone"] = Gone,
        ["quotaExhausted"] = QuotaExhausted ? 1 : 0,
        ["unavailable"] = Unavailable ? 1 : 0,
    };
}

public static class CheckClipsHandler
{
    // Aucun rejeu automatique : la tâche suivante reprendra les clips restés non vérifiés.
    public static void Configure(Wolverine.Runtime.Handlers.HandlerChain chain) => chain.OnAnyException().MoveToErrorQueue();

    // Pas de transaction Wolverine : l'appel à YouTube prend plusieurs secondes, chaque mise à jour est une requête du store.
    [NonTransactional]
    public static async Task<CheckClipsReport> Handle(
        CheckClips command, ICandidateStore candidates, IVideoDetailsSource details, IOptionsMonitor<YoutubeOptions> options, TimeProvider time,
        ILogger<CheckClipsReport> logger, CancellationToken ct)
    {
        var settings = options.CurrentValue;
        if (!settings.Enabled || !details.IsConfigured)
        {
            CatalogueLog.CheckClipsSkipped(logger, settings.Enabled ? "no_key" : "disabled");
            return CheckClipsReport.Disabled;
        }

        var now = time.GetUtcNow();
        var toCheck = await candidates.ListClipsToCheckAsync(now.AddDays(-settings.EffectiveCheckIntervalDays), ct);
        if (toCheck.Count == 0)
        {
            CatalogueLog.CheckClipsRun(logger, 0, 0, 0, false, false);
            return new CheckClipsReport(true, 0, 0, 0, false, false);
        }

        var lookup = await details.GetVideosAsync(toCheck.Select(c => c.VideoId).Distinct().ToList(), ct);
        if (lookup is not VideoDetailsLookup.Found found)
        {
            var quota = lookup is VideoDetailsLookup.QuotaExceeded;
            CatalogueLog.CheckClipsRun(logger, 0, 0, 0, quota, !quota);
            return new CheckClipsReport(true, 0, 0, 0, quota, !quota);
        }

        var present = found.Videos.Select(v => v.VideoId).ToHashSet(StringComparer.Ordinal);
        var stillThere = toCheck.Where(c => present.Contains(c.VideoId)).Select(c => c.CandidateId).ToList();
        var gone = toCheck.Where(c => !present.Contains(c.VideoId)).Select(c => c.CandidateId).ToList();
        if (stillThere.Count > 0)
            await candidates.MarkClipsCheckedAsync(stillThere, now, ct);
        if (gone.Count > 0)
            await candidates.ClearGoneClipsAsync(gone, ct);

        CatalogueLog.CheckClipsRun(logger, toCheck.Count, stillThere.Count, gone.Count, false, false);
        return new CheckClipsReport(true, toCheck.Count, stillThere.Count, gone.Count, false, false);
    }
}

/// <summary>
/// Tâche <c>catalogue-check-clips</c> : le mardi à 5 h UTC, en pause au staging (la copie de la prod lui apporte des identifiants qu'elle ne doit pas
/// relire avec le quota de la prod). Interrupteur fermé ou clé absente : rapport <c>enabled: 0</c>, sans échec.
/// </summary>
public sealed class CheckClipsJob(IMessageBus bus) : IScheduledJob
{
    public const string Id = "catalogue-check-clips";
    public const string DefaultCron = "0 5 * * 2";

    [DisableConcurrentExecution(timeoutInSeconds: 600)]
    [AutomaticRetry(Attempts = 0)]
    public async Task<object?> RunAsync(CancellationToken cancellationToken)
    {
        var result = await bus.InvokeAsync<CheckClipsReport>(new CheckClips(), cancellationToken);
        return result.ToReport();
    }
}

/// <summary>
/// Refuse de démarrer avec <c>Catalogue:Youtube:CheckIntervalDays</c> hors de 1 à 29 jours. Au démarrage seulement : relu à chaud, une valeur
/// invalide retombe sur le défaut (<see cref="YoutubeOptions.EffectiveCheckIntervalDays"/>). Lancé après le rechargement des réglages.
/// </summary>
public sealed class YoutubeOptionsStartupCheck(IOptionsMonitor<YoutubeOptions> options) : IHostedService
{
    public Task StartAsync(CancellationToken cancellationToken)
    {
        var days = options.CurrentValue.CheckIntervalDays;
        return YoutubeOptions.IsValidCheckIntervalDays(days)
            ? Task.CompletedTask
            : throw new OptionsValidationException(
                YoutubeOptions.Section, typeof(YoutubeOptions),
                [$"Catalogue:Youtube:CheckIntervalDays : de 1 à {YoutubeOptions.MaxCheckIntervalDays} jours (reçu {days})."]);
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}
