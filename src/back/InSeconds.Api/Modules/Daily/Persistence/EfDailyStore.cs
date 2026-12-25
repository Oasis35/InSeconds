using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Daily.Domain;
using Microsoft.EntityFrameworkCore;

namespace InSeconds.Api.Modules.Daily.Persistence;

public sealed class EfDailyStore(InSecondsDbContext db) : IDailyStore
{
    /// <summary>Premier entier du verrou de génération (le second est le numéro du jour) : ne croise aucun autre verrou de l'API.</summary>
    private const int GenerationLockNamespace = 0x44_41_49_4C; // « DAIL »

    /// <summary>Premier entier du verrou de la série d'un joueur (le second est dérivé du joueur).</summary>
    private const int StreakLockNamespace = 0x44_53_54_4B; // « DSTK »

    /// <summary>Premier entier du verrou de la photo figée d'un défi (le second est l'identifiant du défi).</summary>
    private const int DayStatsLockNamespace = 0x44_53_54_41; // « DSTA »

    /// <summary>Premier entier du verrou de démarrage d'une partie (le second est dérivé du joueur).</summary>
    private const int StartLockNamespace = 0x44_53_54_52; // « DSTR »

    public async Task LockGenerationAsync(DateOnly day, CancellationToken ct)
    {
        RequireTransaction("La génération d'un défi");
        await db.Database.ExecuteSqlAsync($"SELECT pg_advisory_xact_lock({GenerationLockNamespace}, {day.DayNumber})", ct);
    }

    public async Task LockPlayerStartAsync(Guid playerId, CancellationToken ct)
    {
        RequireTransaction("Le démarrage d'une partie");
        // hashtext donne un entier de 32 bits à partir de l'identifiant : deux joueurs peuvent partager un verrou (collision rarissime),
        // ils s'attendent alors un instant, sans autre conséquence.
        await db.Database.ExecuteSqlAsync(
            $"SELECT pg_advisory_xact_lock({StartLockNamespace}, hashtext({playerId.ToString()}))", ct);
    }

    public async Task LockStreakAsync(Guid playerId, CancellationToken ct)
    {
        RequireTransaction("La mise à jour d'une série");
        await db.Database.ExecuteSqlAsync(
            $"SELECT pg_advisory_xact_lock({StreakLockNamespace}, hashtext({playerId.ToString()}))", ct);
    }

    // Le défi qu'une génération vient d'ajouter dans cette transaction n'est pas encore en base : on le trouve d'abord dans le contexte.
    public async Task<DailyChallenge?> FindChallengeAsync(DateOnly day, CancellationToken ct) =>
        db.Set<DailyChallenge>().Local.FirstOrDefault(c => c.Date == day)
        ?? await db.Set<DailyChallenge>().Include(c => c.Tracks).FirstOrDefaultAsync(c => c.Date == day, ct);

    public Task<DailyChallenge?> FindChallengeAsync(int challengeId, CancellationToken ct) =>
        db.Set<DailyChallenge>().Include(c => c.Tracks).FirstOrDefaultAsync(c => c.Id == challengeId, ct);

    public async ValueTask AddAsync(DailyChallenge challenge, CancellationToken ct) => await db.AddAsync(challenge, ct);

    public async Task<IReadOnlyList<int>> GetForcedTrackIdsAsync(DateOnly day, CancellationToken ct) =>
        await db.Set<ForcedTrack>().AsNoTracking().Where(f => f.Day == day).Select(f => f.TrackId).OrderBy(id => id).ToListAsync(ct);

    public async Task ReplaceForcedTracksAsync(DateOnly day, IReadOnlyCollection<int> trackIds, CancellationToken ct)
    {
        // Suppression tout de suite (dans la transaction de Wolverine), ajouts enregistrés avec elle.
        await db.Set<ForcedTrack>().Where(f => f.Day == day).ExecuteDeleteAsync(ct);
        db.AddRange(trackIds.Distinct().Select(id => new ForcedTrack(day, id)));
    }

    public async Task PurgeForcedTracksBeforeAsync(DateOnly day, CancellationToken ct) =>
        await db.Set<ForcedTrack>().Where(f => f.Day < day).ExecuteDeleteAsync(ct);

    public async Task LockSessionWritesAsync(CancellationToken ct)
    {
        RequireTransaction("La réparation d'un défi");
        // SHARE : bloque INSERT/UPDATE/DELETE des parties (ROW EXCLUSIVE) et attend celles en cours ; les lectures et FOR UPDATE passent.
        await db.Database.ExecuteSqlRawAsync("LOCK TABLE daily.sessions IN SHARE MODE", ct);
    }

    public async Task<ChallengeUsage> GetChallengeUsageAsync(int challengeId, CancellationToken ct)
    {
        var sessions = db.Set<DailySession>().AsNoTracking().Where(s => s.ChallengeId == challengeId);
        var started = await sessions.CountAsync(ct);
        var pending = await sessions.CountAsync(s => s.Status == SessionStatus.Pending, ct);
        var answered = await db.Set<SessionAnswer>().AsNoTracking()
            .Where(a => sessions.Any(s => s.Id == a.SessionId))
            .Select(a => (int)a.Position).Distinct().ToListAsync(ct);
        var locked = await sessions.Where(s => s.CurrentPosition != null).Select(s => (int)s.CurrentPosition!.Value).Distinct().ToListAsync(ct);
        return new ChallengeUsage(started, pending, answered.Concat(locked).ToHashSet());
    }

    public async Task ExpireStaleSessionsAsync(Guid playerId, DateOnly today, DateTimeOffset now, CancellationToken ct)
    {
        // Un seul UPDATE conditionnel, pas une lecture puis une écriture : une partie que le joueur termine au même moment (sa transaction tient
        // le verrou de la ligne) n'est jamais repassée en « expirée » une fois comptés son score et sa série.
        await db.Set<DailySession>()
            .Where(s => s.PlayerId == playerId && s.Status == SessionStatus.Pending
                && db.Set<DailyChallenge>().Any(c => c.Id == s.ChallengeId && c.Date < today))
            .ExecuteUpdateAsync(set => set.SetProperty(s => s.Status, SessionStatus.Expired).SetProperty(s => s.EndedAt, now), ct);
    }

    // Même UPDATE conditionnel que l'expiration d'un joueur : une partie terminée au même moment n'est jamais repassée en « expirée ».
    public Task<int> ExpireAllStaleSessionsAsync(DateOnly before, DateTimeOffset now, CancellationToken ct) =>
        db.Set<DailySession>()
            .Where(s => s.Status == SessionStatus.Pending && db.Set<DailyChallenge>().Any(c => c.Id == s.ChallengeId && c.Date < before))
            .ExecuteUpdateAsync(set => set.SetProperty(s => s.Status, SessionStatus.Expired).SetProperty(s => s.EndedAt, now), ct);

    public async Task<IReadOnlyCollection<Guid>> ListPlayersWithFinishedSessionAsync(int challengeId, IReadOnlyCollection<Guid> playerIds, CancellationToken ct) =>
        await db.Set<DailySession>()
            .Where(s => s.ChallengeId == challengeId && playerIds.Contains(s.PlayerId)
                && (s.Status == SessionStatus.Completed || s.Status == SessionStatus.Abandoned))
            .Select(s => s.PlayerId)
            .ToListAsync(ct);

    public async Task<IReadOnlyDictionary<Guid, int>> ListStreaksWithoutFreezeAsync(
        IReadOnlyCollection<Guid> playerIds, DateOnly lastPlayed, int minStreak, CancellationToken ct) =>
        await db.Set<DailyStreak>()
            .Where(s => playerIds.Contains(s.PlayerId) && s.LastPlayedDate == lastPlayed && s.CurrentStreak >= minStreak && s.Freezes == 0)
            .ToDictionaryAsync(s => s.PlayerId, s => s.CurrentStreak, ct);

    public async Task<IReadOnlyCollection<Guid>> ListPlayersWithSessionAsync(int challengeId, IReadOnlyCollection<Guid> playerIds, CancellationToken ct) =>
        await db.Set<DailySession>().Where(s => s.ChallengeId == challengeId && playerIds.Contains(s.PlayerId)).Select(s => s.PlayerId).ToListAsync(ct);

    public Task<DailySession?> FindSessionAsync(Guid playerId, int challengeId, CancellationToken ct) =>
        db.Set<DailySession>().Include(s => s.Answers).FirstOrDefaultAsync(s => s.PlayerId == playerId && s.ChallengeId == challengeId, ct);

    public async Task<DailySession?> FindSessionForUpdateAsync(int sessionId, Guid playerId, CancellationToken ct)
    {
        RequireTransaction("La lecture d'une partie à modifier");
        // FOR UPDATE doit rester à la fin de la requête : pas de composition (Include) derrière FromSql. Les réponses se chargent à part, EF
        // les rattache à la partie.
        var session = (await db.Set<DailySession>()
                .FromSql($"SELECT * FROM daily.sessions WHERE id = {sessionId} AND player_id = {playerId} FOR UPDATE")
                .ToListAsync(ct))
            .SingleOrDefault();
        if (session is not null)
            await db.Set<SessionAnswer>().Where(a => a.SessionId == sessionId).LoadAsync(ct);
        return session;
    }

    public async ValueTask AddAsync(DailySession session, CancellationToken ct) => await db.AddAsync(session, ct);

    // Une série ajoutée plus tôt dans la même transaction (gel offert à la création du compte) n'est pas encore en base.
    public async Task<DailyStreak?> FindStreakAsync(Guid playerId, CancellationToken ct) =>
        db.Set<DailyStreak>().Local.FirstOrDefault(s => s.PlayerId == playerId)
        ?? await db.Set<DailyStreak>().FirstOrDefaultAsync(s => s.PlayerId == playerId, ct);

    public void Add(DailyStreak streak) => db.Add(streak);

    public async Task LockDayStatsAsync(int challengeId, CancellationToken ct)
    {
        RequireTransaction("La photo figée d'un jour");
        await db.Database.ExecuteSqlAsync($"SELECT pg_advisory_xact_lock({DayStatsLockNamespace}, {challengeId})", ct);
    }

    public Task<DayStatsSnapshot?> FindDayStatsAsync(int challengeId, CancellationToken ct) =>
        db.Set<DayStatsSnapshot>().FirstOrDefaultAsync(s => s.ChallengeId == challengeId, ct);

    public void Add(DayStatsSnapshot snapshot) => db.Add(snapshot);

    // Un verrou « de transaction » est relâché dès la fin d'une requête hors transaction : il ne protégerait rien.
    private void RequireTransaction(string what)
    {
        if (db.Database.CurrentTransaction is null)
            throw new InvalidOperationException($"{what} doit tourner dans une transaction.");
    }
}
