using Hangfire;
using InSeconds.Api.Infrastructure.Jobs;
using InSeconds.Api.Infrastructure.Time;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Daily.Domain;
using Microsoft.Extensions.Options;
using Wolverine;

namespace InSeconds.Api.Modules.Daily.Application;

/// <summary>
/// Génère le défi d'un jour. Une seule logique pour les deux chemins : la tâche de minuit (lancée
/// aussi à la main depuis <c>/jobs</c>) et le secours à la volée quand un joueur arrive sans défi. Ne fait rien si le
/// défi existe.
/// </summary>
/// <param name="Day">Le jour de jeu du défi.</param>
/// <param name="Origin">Qui le génère : enregistré avec le défi.</param>
public sealed record GenerateDailyChallenge(DateOnly Day, ChallengeOrigin Origin);

public enum GenerationOutcome
{
    /// <summary>Le défi a été créé.</summary>
    Created,

    /// <summary>Il existait déjà (une autre génération l'a créé avant, ou tout simplement la tâche de minuit) : rien n'a changé.</summary>
    AlreadyExists,

    /// <summary>Pas assez de morceaux jouables hors cooldown : rien n'a été créé.</summary>
    PoolInsufficient,
}

/// <param name="ChallengeId">Le défi créé ou déjà présent ; vide si le pool est insuffisant.</param>
/// <param name="TrackCount">Les morceaux du défi (0 si le pool est insuffisant).</param>
/// <param name="EligibleCount">Les morceaux que le tirage pouvait choisir (renseigné quand le défi vient d'être tiré).</param>
/// <param name="Requested">Les morceaux demandés par <c>Daily:TracksPerChallenge</c>.</param>
/// <param name="Relaxation">Les règles de diversité lâchées pour tirer ce défi (<see cref="DiversityRelaxation"/>, 0 : aucune).</param>
public sealed record GenerateChallengeResult(
    GenerationOutcome Outcome, DateOnly Day, int? ChallengeId, int TrackCount, int EligibleCount, int Requested, int Relaxation = 0)
{
    /// <summary>Le compte rendu d'une tâche (Hangfire le garde, <c>GET /api/admin/jobs/last-runs</c> le rend).</summary>
    public Dictionary<string, object?> ToReport() => new()
    {
        ["created"] = Outcome == GenerationOutcome.Created,
        ["date"] = Day.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture),
        ["challengeId"] = ChallengeId,
        ["tracks"] = TrackCount,
        // Lu par le panneau Système de l'admin : plus de 0, le tirage a dû lâcher une règle de diversité (alerte « ! »).
        ["relaxation"] = Relaxation,
    };
}

public static class GenerateDailyChallengeHandler
{
    // Une transaction (celle de Wolverine, AutoApplyTransactions) : le verrou de génération la couvre, et le défi et ses
    // morceaux sont enregistrés ensemble ou pas du tout.
    public static async Task<GenerateChallengeResult> Handle(
        GenerateDailyChallenge command,
        IDailyStore store,
        ITrackDirectory tracks,
        IDailyTrackUsage usage,
        ITrackSelector selector,
        IOptionsMonitor<DailyOptions> options,
        DailyRules rules,
        ILogger<GenerateDailyChallenge> logger,
        CancellationToken ct)
    {
        var day = command.Day;
        var requested = options.CurrentValue.EffectiveTracksPerChallenge;
        if (requested != options.CurrentValue.TracksPerChallenge)
            DailyLog.InvalidTracksPerChallenge(logger, options.CurrentValue.TracksPerChallenge, requested);

        // Deux générations du même jour se croisent : la seconde attend ici que la première ait enregistré.
        await store.LockGenerationAsync(day, ct);

        if (await store.FindChallengeAsync(day, ct) is { } existing)
        {
            DailyLog.ChallengeAlreadyExists(logger, day);
            return new GenerateChallengeResult(GenerationOutcome.AlreadyExists, day, existing.Id, existing.Tracks.Count, 0, requested);
        }

        var candidates = await tracks.ListPlayableIdsAsync(ct);
        var inCooldown = await usage.GetTracksInCooldownAsync(day, ct);
        var forced = await store.GetForcedTrackIdsAsync(day, ct);
        var traits = await DiversityTraitsLoader.LoadAsync(tracks, candidates, inCooldown, forced, ct);
        var selection = ForcedTrackSelection.Select(selector, candidates, inCooldown, forced, requested, DailyChallenge.SeedOf(day), traits);
        if (!selection.IsSufficient)
        {
            DailyLog.PoolInsufficient(logger, selection.EligibleCount, requested, day);
            return new GenerateChallengeResult(GenerationOutcome.PoolInsufficient, day, null, 0, selection.EligibleCount, requested);
        }

        // Les règles de la seconde tentative et des indices se figent ici : un réglage changé ensuite ne vaut que pour le défi suivant.
        var challenge = DailyChallenge.Create(day, command.Origin, selection.TrackIds, rules.Snapshot());
        await store.AddAsync(challenge, ct);
        await store.PurgeForcedTracksBeforeAsync(day, ct);

        if (selection.Relaxation != DiversityRelaxation.Strict)
            LogRelaxation(logger, day, selection, inCooldown, forced, challenge, traits);

        var lost = forced.Count(id => !selection.TrackIds.Contains(id));
        if (lost > 0)
            DailyLog.ForcedTracksReplaced(logger, lost, forced.Count, day);

        DailyLog.ChallengeGenerated(logger, day, challenge.Tracks.Count, command.Origin);
        return new GenerateChallengeResult(
            GenerationOutcome.Created, day, challenge.Id, challenge.Tracks.Count, selection.EligibleCount, requested, (int)selection.Relaxation);
    }

    /// <summary>
    /// Le détail du journal 1321 : quelles règles ont sauté et pourquoi (le pool ne laissait pas assez de variété). Seulement des nombres et
    /// des noms de règles : ni artiste, ni titre, ni genre nommé.
    /// </summary>
    private static void LogRelaxation(
        ILogger logger, DateOnly day, TrackSelection selection, IReadOnlySet<int> inCooldown, IReadOnlyCollection<int> forced,
        DailyChallenge challenge, IReadOnlyDictionary<int, TrackTraits> traits)
    {
        var eligible = traits.Values.Where(t => !inCooldown.Contains(t.Id)).ToList();
        var active = DiversityRules.For(selection.Relaxation);
        var rules = string.Join(", ", new[] { active.Genre ? null : "genre", active.Decade ? null : "décennie", active.Artist ? null : "artiste" }
            .OfType<string>());
        var imposed = challenge.Tracks.Count(t => forced.Contains(t.TrackId));
        DailyLog.DiversityRelaxed(
            logger, day, rules, eligible.Count, eligible.SelectMany(t => t.Artists).Distinct().Count(),
            eligible.SelectMany(t => t.Genres).Distinct().Count(), eligible.Where(t => t.Decade is not null).Select(t => t.Decade).Distinct().Count(), imposed);
    }
}

/// <summary>
/// Tâche <c>daily-generate-challenge</c> : génère le défi du jour de jeu en cours, chaque nuit à
/// minuit UTC. **Un pool insuffisant lève une exception** : sans elle, Hangfire compterait un succès et ne réessaierait
/// pas ; la tâche réessaie toutes les 10 minutes pendant la journée (144 essais), jusqu'à ce que le pool soit regarni.
/// </summary>
public sealed class GenerateDailyChallengeJob(IMessageBus bus, IGameCalendar calendar) : IScheduledJob
{
    public const string Id = "daily-generate-challenge";
    public const string DefaultCron = "0 0 * * *";

    /// <summary>Un essai toutes les 10 minutes pendant 24 h (le défaut de Hangfire s'arrête à 10 essais).</summary>
    public const int RetryAttempts = 144;

    // Le verrou de génération (en base) protège aussi d'une exécution simultanée ; celui-ci évite d'en empiler deux.
    [DisableConcurrentExecution(timeoutInSeconds: 60)]
    [AutomaticRetry(Attempts = RetryAttempts, DelaysInSeconds = [600])]
    public async Task<object?> RunAsync(CancellationToken cancellationToken)
    {
        var result = await bus.InvokeAsync<GenerateChallengeResult>(
            new GenerateDailyChallenge(calendar.Today, ChallengeOrigin.Nightly), cancellationToken);
        return result.Outcome == GenerationOutcome.PoolInsufficient
            ? throw new JobFailedException(DailyAdminErrorCodes.PoolInsufficient)
            : result.ToReport();
    }
}

internal static partial class DailyLog
{
    [LoggerMessage(EventId = 1303, Level = LogLevel.Warning,
        Message = "Daily:TracksPerChallenge vaut {Configured} : {Used} morceaux utilisés à la place.")]
    public static partial void InvalidTracksPerChallenge(ILogger logger, int configured, int used);

    [LoggerMessage(EventId = 1300, Level = LogLevel.Information,
        Message = "Défi du {Day} généré : {TrackCount} morceaux ({Origin}).")]
    public static partial void ChallengeGenerated(ILogger logger, DateOnly day, int trackCount, ChallengeOrigin origin);

    [LoggerMessage(EventId = 1315, Level = LogLevel.Warning,
        Message = "{Lost} morceau(x) imposé(s) sur {Forced} absent(s) du défi du {Day} (cooldown, désactivé, sans extrait ou au-delà du nombre de morceaux du défi).")]
    public static partial void ForcedTracksReplaced(ILogger logger, int lost, int forced, DateOnly day);

    [LoggerMessage(EventId = 1321, Level = LogLevel.Warning,
        Message = "Défi du {Day} tiré sans toutes les règles de diversité, lâchées : {Rules}. Pool tirable : {Eligible} morceaux, {Artists} artistes, {Genres} genres, {Decades} décennies ; {Forced} imposé(s) par l'admin.")]
    public static partial void DiversityRelaxed(
        ILogger logger, DateOnly day, string rules, int eligible, int artists, int genres, int decades, int forced);

    [LoggerMessage(EventId = 1301, Level = LogLevel.Information,
        Message = "Défi du {Day} déjà présent, génération ignorée.")]
    public static partial void ChallengeAlreadyExists(ILogger logger, DateOnly day);

    // Niveau Error : c'est ce qui doit alerter. La tâche réessaie, le message se répète tant que le pool manque.
    [LoggerMessage(EventId = 1302, Level = LogLevel.Error,
        Message = "Pool insuffisant : {Eligible} morceau(x) tirable(s), {Required} requis pour le défi du {Day}.")]
    public static partial void PoolInsufficient(ILogger logger, int eligible, int required, DateOnly day);
}
