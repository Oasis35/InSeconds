using Hangfire;
using InSeconds.Api.Infrastructure.Jobs;
using InSeconds.Api.Infrastructure.Time;
using InSeconds.Api.Modules.Playlists.Domain;
using Wolverine;

namespace InSeconds.Api.Modules.Playlists.Application;

/// <summary>
/// Supprime les défis sur playlist que personne n'a joués depuis <c>Playlists:PurgeAfterDays</c> (90 jours par défaut) : la dernière partie, sinon la
/// création. Leurs morceaux et les parties des joueurs partent avec (cascade). Rend le nombre de défis supprimés.
/// </summary>
public sealed record PurgeUnplayedChallenges;

public static class PurgeUnplayedChallengesHandler
{
    public static async Task<int> Handle(
        PurgeUnplayedChallenges command, IChallengeStore store, IPoolAdditionStore additions, IPlaylistSourceStore sources, IRefreshJournal journal, IPlaylistImportStore imports, PlaylistsRules rules, TimeProvider time, ILogger<PurgeUnplayedChallenges> logger, CancellationToken ct)
    {
        var cutoff = time.GetUtcNow().AddDays(-rules.PurgeAfterDays);
        var count = await store.DeleteUnplayedSinceAsync(cutoff, ct);
        // Les morceaux ajoutés à la main à une playlist dont plus aucun défi n'existe partent avec elle.
        await additions.DeleteOrphansAsync(ct);
        // Et la taille connue d'une playlist Deezer dont plus aucun défi ne se sert.
        await sources.DeleteOrphansAsync(ct);
        // Les playlists supprimées par leur dernier créateur, que l'admin n'a pas effacées avant : ligne et journal partent au bout de la durée de conservation.
        await sources.PurgeDeletedBeforeAsync(time.GetUtcNow().AddDays(-PlaylistsRules.DeletedRetentionDays), ct);
        // Le journal des vérifications : au-delà de la durée de conservation, ou d'une playlist dont plus aucun défi ne se sert.
        await journal.PurgeAsync(time.GetUtcNow().AddDays(-PlaylistsRules.JournalRetentionDays), ct);
        // Les préparations abandonnées (en échec, ou dont le message s'est perdu).
        await imports.PurgeBeforeAsync(time.GetUtcNow() - PlaylistImport.KeptFor, ct);
        PlaylistsLog.ChallengesPurged(logger, count, rules.PurgeAfterDays);
        return count;
    }
}

/// <summary>Compte les jours passés qui ne le sont pas encore (<see cref="PlaylistDayStats"/>) ; rend leur nombre.</summary>
public sealed record CountPlaylistDays;

public static class CountPlaylistDaysHandler
{
    public static Task<int> Handle(CountPlaylistDays command, IPlaylistDayStatsStore stats, IGameCalendar calendar, CancellationToken ct) =>
        stats.CountUntilAsync(calendar.Today.AddDays(-1), ct);
}

/// <summary>
/// Tâche <c>playlists-purge-challenges</c>, chaque nuit à 3 h 40 UTC : applique la durée de conservation des défis sur playlist (RGPD art. 5.1.e).
/// Trois étapes, chacune dans sa transaction : les compteurs des jours passés, la marque « clos » des défis de groupe arrivés à leur date de fin, puis la purge (la même tâche, la
/// même heure, un seul contrôle healthchecks). Un compteur en échec arrête la tâche avant la purge : la purge n'efface rien sans l'avoir compté. En échec, la tâche se retente (Hangfire,
/// puis le soir suivant).
/// </summary>
public sealed class PlaylistsPurgeJob(IMessageBus bus) : IScheduledJob
{
    public const string Id = "playlists-purge-challenges";
    public const string DefaultCron = "40 3 * * *";

    [DisableConcurrentExecution(timeoutInSeconds: 600)]
    [AutomaticRetry(Attempts = 3)]
    public async Task<object?> RunAsync(CancellationToken cancellationToken)
    {
        var days = await bus.InvokeAsync<int>(new CountPlaylistDays(), cancellationToken);
        var closed = await bus.InvokeAsync<int>(new CloseExpiredGroupChallenges(), cancellationToken);
        var challenges = await bus.InvokeAsync<int>(new PurgeUnplayedChallenges(), cancellationToken);
        // Un dictionnaire : Hangfire n'écrit pas les propriétés à zéro d'un objet.
        return new Dictionary<string, object?> { ["challenges"] = challenges, ["groupChallengesClosed"] = closed, ["daysCounted"] = days };
    }
}
