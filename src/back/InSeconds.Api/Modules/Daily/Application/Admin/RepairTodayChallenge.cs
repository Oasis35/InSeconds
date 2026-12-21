using InSeconds.Api.Infrastructure.Time;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Daily.Domain;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Daily.Application;

// Réparer le défi DU JOUR (jamais un autre jour : un jour passé est figé ou en cours de fermeture, piège 18 ; demain n'est pas tiré à l'avance).
// Trois gestes : le générer s'il manque, changer un morceau, tout refaire. Le tirage est celui de la génération (ITrackSelector, cooldown).
// Aucune trace conservée de l'action : pas de table, pas d'historique ; seulement des journaux techniques (nombres et position, jamais de joueur).

/// <summary>Un morceau du défi du jour, vu de l'admin (l'admin a le droit de le connaître : piège 31 ne vaut que pour les joueurs).</summary>
/// <param name="ReplaceBlocked"><c>played</c> (réponse ou verrou sur ce morceau), <c>in_progress</c> (des parties en cours), ou vide : il peut être remplacé.</param>
public sealed record TodayRepairTrack(int Position, string Artist, string Title, string? ReplaceBlocked);

/// <param name="HasChallenge">Le défi du jour existe.</param>
/// <param name="StartedSessions">Parties commencées sur ce défi, tout statut.</param>
/// <param name="PendingSessions">Parties encore en cours.</param>
/// <param name="RegenerateBlocked"><c>sessions_started</c> ou vide : le défi entier peut être refait.</param>
public sealed record TodayRepairResponse(
    DateOnly Date, bool HasChallenge, int StartedSessions, int PendingSessions, string? RegenerateBlocked, IReadOnlyList<TodayRepairTrack> Tracks);

/// <summary>Les valeurs publiées de <see cref="TodayRepairTrack.ReplaceBlocked"/> et <see cref="TodayRepairResponse.RegenerateBlocked"/>.</summary>
public static class RepairBlocks
{
    public const string TrackPlayed = "played";
    public const string InProgress = "in_progress";
    public const string SessionsStarted = "sessions_started";

    public static string? Of(RepairRefusal refusal) => refusal switch
    {
        RepairRefusal.TrackAlreadyPlayed => TrackPlayed,
        RepairRefusal.SessionsInProgress => InProgress,
        RepairRefusal.SessionsStarted => SessionsStarted,
        _ => null,
    };
}

public static class GetTodayRepairEndpoint
{
    /// <summary><c>GET /api/admin/daily/today/repair</c> : l'état du défi du jour et ce que l'admin peut y réparer (les boutons grisés de l'écran Jour).</summary>
    [WolverineGet("/api/admin/daily/today/repair", OperationId = "getTodayRepair")]
    public static async Task<TodayRepairResponse> Get(IDailyStore store, ITrackDirectory directory, IGameCalendar calendar, CancellationToken ct)
    {
        var today = calendar.Today;
        var challenge = await store.FindChallengeAsync(today, ct);
        if (challenge is null)
            return new TodayRepairResponse(today, false, 0, 0, null, []);

        var usage = await store.GetChallengeUsageAsync(challenge.Id, ct);
        var ordered = challenge.Tracks.OrderBy(t => t.Position).ToList();
        var infos = await directory.GetAsync(ordered.Select(t => t.TrackId).ToList(), ct);
        var tracks = ordered.Select(t =>
        {
            infos.TryGetValue(t.TrackId, out var info);
            return new TodayRepairTrack(
                t.Position, info?.Artist ?? "", info?.DisplayTitle ?? "", RepairBlocks.Of(ChallengeRepairPolicy.CanReplace(t.Position, usage)));
        }).ToList();
        return new TodayRepairResponse(
            today, true, usage.StartedSessions, usage.PendingSessions, RepairBlocks.Of(ChallengeRepairPolicy.CanRegenerate(usage)), tracks);
    }
}

/// <summary>Le défi du jour généré (ou déjà là, ou impossible) par la route.</summary>
public sealed record GenerateTodayContext(GenerateChallengeResult Result);

public static class GenerateTodayChallengeEndpoint
{
    /// <summary>
    /// Génère le défi du jour par la logique de génération (même verrou, même tirage). Fait dans le chargement, dans la transaction de Wolverine,
    /// comme le secours à la volée du démarrage d'une partie : un refus (déjà là, pool insuffisant) n'a rien écrit.
    /// </summary>
    public static async Task<GenerateTodayContext> LoadAsync(
        IDailyStore store, ITrackDirectory tracks, IDailyTrackUsage usage, ITrackSelector selector, IOptionsMonitor<DailyOptions> options,
        [NotBody] DailyRules rules, IGameCalendar calendar, ILogger<GenerateDailyChallenge> logger, CancellationToken ct) =>
        new(await GenerateDailyChallengeHandler.Handle(
            new GenerateDailyChallenge(calendar.Today, ChallengeOrigin.Admin), store, tracks, usage, selector, options, rules, logger, ct));

    public static ProblemDetails Validate(GenerateTodayContext context) => context.Result.Outcome switch
    {
        GenerationOutcome.AlreadyExists => DailyProblems.ChallengeExists(),
        GenerationOutcome.PoolInsufficient => DailyProblems.PoolInsufficient(),
        _ => WolverineContinue.NoProblems,
    };

    /// <summary>
    /// <c>POST /api/admin/daily/today/generate</c> : génère le défi **du jour** s'il manque. 409 <c>daily.challenge_exists</c> s'il existe,
    /// 409 <c>daily.pool_insufficient</c> si le pool ne suffit pas. Sans risque : aucune partie ne peut exister sans défi.
    /// </summary>
    [WolverinePost("/api/admin/daily/today/generate", OperationId = "generateTodayChallenge")]
    [EmptyResponse]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public static void Post([NotBody] GenerateTodayContext context, ILogger<GenerateDailyChallenge> logger) =>
        DailyLog.TodayChallengeGeneratedByAdmin(logger, context.Result.TrackCount);
}

/// <summary>Le défi du jour, ce que les parties en ont pris, et le tirage préparé (rien n'est encore écrit).</summary>
public sealed record RepairContext(DailyChallenge? Challenge, ChallengeUsage? Usage, TrackSelection? Selection);

public static class ReplaceTodayTrackEndpoint
{
    /// <summary>
    /// Réserve la génération du jour et les écritures de parties, lit ce qu'elles ont pris, puis prépare le tirage du remplaçant (même sélecteur
    /// que la génération, mêmes candidats, même cooldown : les morceaux du défi du jour y sont déjà, le remplaçant est donc un autre).
    /// </summary>
    public static async Task<RepairContext> LoadAsync(
        int position, IDailyStore store, ITrackDirectory tracks, IDailyTrackUsage usage, ITrackSelector selector, IGameCalendar calendar, CancellationToken ct)
    {
        var today = calendar.Today;
        await store.LockGenerationAsync(today, ct);
        var challenge = await store.FindChallengeAsync(today, ct);
        if (challenge is null || challenge.Tracks.All(t => t.Position != position))
            return new RepairContext(challenge, null, null);

        await store.LockSessionWritesAsync(ct);
        var used = await store.GetChallengeUsageAsync(challenge.Id, ct);
        if (ChallengeRepairPolicy.CanReplace(position, used) != RepairRefusal.None)
            return new RepairContext(challenge, used, null);

        var playable = await tracks.ListPlayableIdsAsync(ct);
        var inCooldown = await usage.GetTracksInCooldownAsync(today, ct);
        // Les quatre autres morceaux du défi comptent pour les règles de diversité du remplaçant.
        var others = challenge.Tracks.Where(t => t.Position != position).Select(t => t.TrackId).ToList();
        var traits = await DiversityTraitsLoader.LoadAsync(tracks, playable, inCooldown, others, ct);
        var selection = selector.SelectDiverse(playable, inCooldown, 1, DailyChallenge.SeedOf(today) + position, traits, others);
        return new RepairContext(challenge, used, selection);
    }

    public static ProblemDetails Validate(int position, [NotBody] RepairContext context)
    {
        if (context.Challenge is null)
            return DailyProblems.ChallengeMissing();
        if (context.Usage is null)
            return DailyProblems.TrackNotFound();
        return ChallengeRepairPolicy.CanReplace(position, context.Usage) switch
        {
            RepairRefusal.TrackAlreadyPlayed => DailyProblems.RepairTrackPlayed(),
            RepairRefusal.SessionsInProgress => DailyProblems.RepairSessionsInProgress(),
            _ => context.Selection is { IsSufficient: true } ? WolverineContinue.NoProblems : DailyProblems.PoolInsufficient(),
        };
    }

    /// <summary>
    /// <c>POST /api/admin/daily/today/tracks/{position}/replace</c> : remplace le morceau du défi **du jour** à cette position par un autre tiré du
    /// pool (même règle de tirage). Refusé si une réponse ou un verrou porte sur ce morceau (409 <c>daily.repair_track_played</c>), ou si des parties
    /// sont en cours (409 <c>daily.repair_sessions_in_progress</c> : leur navigateur garde les extraits reçus au démarrage). 404
    /// <c>daily.challenge_missing</c> sans défi, <c>daily.track_not_found</c> pour une position hors du défi, 409 <c>daily.pool_insufficient</c>.
    /// </summary>
    [WolverinePost("/api/admin/daily/today/tracks/{position}/replace", OperationId = "replaceTodayTrack")]
    [EmptyResponse]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public static void Post(int position, [NotBody] RepairContext context, ILogger<GenerateDailyChallenge> logger)
    {
        context.Challenge!.ReplaceTrack(position, context.Selection!.TrackIds[0]);
        DailyLog.TodayTrackReplacedByAdmin(logger, position);
    }
}

public static class RegenerateTodayChallengeEndpoint
{
    /// <summary>Même préparation que le remplacement d'un morceau, pour tout le défi : tirage du nombre de morceaux demandé, cooldown compris.</summary>
    public static async Task<RepairContext> LoadAsync(
        IDailyStore store, ITrackDirectory tracks, IDailyTrackUsage usage, ITrackSelector selector, IOptionsMonitor<DailyOptions> options,
        IGameCalendar calendar, CancellationToken ct)
    {
        var today = calendar.Today;
        await store.LockGenerationAsync(today, ct);
        var challenge = await store.FindChallengeAsync(today, ct);
        if (challenge is null)
            return new RepairContext(null, null, null);

        await store.LockSessionWritesAsync(ct);
        var used = await store.GetChallengeUsageAsync(challenge.Id, ct);
        if (ChallengeRepairPolicy.CanRegenerate(used) != RepairRefusal.None)
            return new RepairContext(challenge, used, null);

        var playable = await tracks.ListPlayableIdsAsync(ct);
        var inCooldown = await usage.GetTracksInCooldownAsync(today, ct);
        var traits = await DiversityTraitsLoader.LoadAsync(tracks, playable, inCooldown, [], ct);
        var selection = selector.SelectDiverse(
            playable, inCooldown, options.CurrentValue.EffectiveTracksPerChallenge, DailyChallenge.SeedOf(today), traits, []);
        return new RepairContext(challenge, used, selection);
    }

    public static ProblemDetails Validate([NotBody] RepairContext context)
    {
        if (context.Challenge is null)
            return DailyProblems.ChallengeMissing();
        if (ChallengeRepairPolicy.CanRegenerate(context.Usage!) == RepairRefusal.SessionsStarted)
            return DailyProblems.RepairSessionsStarted();
        return context.Selection is { IsSufficient: true } ? WolverineContinue.NoProblems : DailyProblems.PoolInsufficient();
    }

    /// <summary>
    /// <c>POST /api/admin/daily/today/regenerate</c> : refait tous les morceaux du défi **du jour** (mêmes règles de tirage ; les morceaux actuels, en
    /// cooldown du jour, ne reviennent pas). Refusé dès qu'une partie a commencé : 409 <c>daily.repair_sessions_started</c>. 404
    /// <c>daily.challenge_missing</c> sans défi, 409 <c>daily.pool_insufficient</c>.
    /// </summary>
    [WolverinePost("/api/admin/daily/today/regenerate", OperationId = "regenerateTodayChallenge")]
    [EmptyResponse]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public static void Post([NotBody] RepairContext context, [NotBody] DailyRules rules, ILogger<GenerateDailyChallenge> logger)
    {
        context.Challenge!.ReplaceAllTracks(context.Selection!.TrackIds, rules.Snapshot());
        DailyLog.TodayChallengeRegeneratedByAdmin(logger, context.Selection.TrackIds.Count);
    }
}
