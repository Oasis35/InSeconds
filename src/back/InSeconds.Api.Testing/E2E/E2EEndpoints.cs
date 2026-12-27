using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Infrastructure.Settings;
using InSeconds.Api.Infrastructure.Time;
using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Catalogue.Domain;
using InSeconds.Api.Modules.Daily.Application;
using InSeconds.Api.Modules.Daily.Domain;
using InSeconds.Api.Modules.Live.Application;
using InSeconds.Api.Modules.Players.Application;
using InSeconds.Api.Modules.Players.Domain;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.Api.Testing.Deezer;
using InSeconds.Api.Testing.Email;
using InSeconds.Api.Testing.YouTube;
using InSeconds.Deezer;
using InSeconds.YouTube;
using Microsoft.EntityFrameworkCore;
using Wolverine;

namespace InSeconds.Api.Testing.E2E;

/// <summary>
/// Routes réservées aux tests (E2E Playwright), servies uniquement par l'hôte de test : l'API de prod
/// ne les connaît pas (S9). À compléter au fil des modules (seed, connexion admin, défi du jour…).
/// </summary>
public static class E2EEndpoints
{
    public const string Prefix = "/api/e2e";
    public const string AdminEmail = "admin-e2e@e2e.test";
    public const string AdminPseudo = "AdminE2E";

    public static IServiceCollection AddE2E(this IServiceCollection services)
    {
        services.AddSingleton<DatabaseResetter>();
        return services;
    }

    public static IEndpointRouteBuilder MapE2EEndpoints(this IEndpointRouteBuilder routes)
    {
        var e2e = routes.MapGroup(Prefix).ExcludeFromDescription();

        // Vide les tables des modules, les emails capturés, et remet les faux Deezer et YouTube, leurs caches et le quota de recherche à zéro.
        e2e.MapPost("/reset", async (DatabaseResetter resetter, CapturingEmailSender emails, FakeDeezerState deezer, FakeYouTubeState youtube, VideoDetailsStore videoStore, SearchQuotaGate quotaGate, DeezerCache deezerCache, IPlaylistCacheStore cacheStore, CancellationToken ct) =>
            Results.Ok(new ResetResponse(await ResetAsync(resetter, emails, deezer, youtube, videoStore, quotaGate, deezerCache, cacheStore, ct))));

        // Le pool de test : 50 morceaux jouables et 5 sans extrait, avec leurs défis (rien si le pool n'est pas vide).
        e2e.MapPost("/seed-catalogue", async (InSecondsDbContext db, TimeProvider time, CancellationToken ct) =>
            Results.Ok(new SeedResponse(await CatalogueSeed.SeedAsync(db, time, ct))));

        // Remise à zéro complète puis seed du catalogue (le fixture E2E envoie un jeton admin, ignoré ici).
        e2e.MapPost("/reseed", async (
            DatabaseResetter resetter, CapturingEmailSender emails, FakeDeezerState deezer, FakeYouTubeState youtube, VideoDetailsStore videoStore, SearchQuotaGate quotaGate, DeezerCache deezerCache,
            IPlaylistCacheStore cacheStore, InSecondsDbContext db, TimeProvider time, CancellationToken ct) =>
        {
            await ResetAsync(resetter, emails, deezer, youtube, videoStore, quotaGate, deezerCache, cacheStore, ct);
            return Results.Ok(new SeedResponse(await CatalogueSeed.SeedAsync(db, time, ct)));
        });

        // Génère le défi du jour tout de suite, sans Hangfire (les fixtures qui ont juste besoin d'un défi) :
        // 200 avec { created } (false si le défi existait déjà), 422 admin.pool_insufficient si le pool ne suffit pas.
        e2e.MapPost("/generate-today", async (IMessageBus bus, IGameCalendar calendar, CancellationToken ct) =>
        {
            var result = await bus.InvokeAsync<GenerateChallengeResult>(new GenerateDailyChallenge(calendar.Today, ChallengeOrigin.Admin), ct);
            return result.Outcome == GenerationOutcome.PoolInsufficient
                ? Results.UnprocessableEntity(new { code = DailyAdminErrorCodes.PoolInsufficient, eligible = result.EligibleCount, required = result.Requested })
                : Results.Ok(new GenerateTodayResponse(result.Outcome == GenerationOutcome.Created, result.TrackCount));
        });

        // Retire le défi du jour (et ses morceaux), le pool restant : le défi renaît à la première partie (génération à la volée).
        e2e.MapPost("/delete-challenge", async (InSecondsDbContext db, IGameCalendar calendar, CancellationToken ct) =>
        {
            var day = calendar.Today;
            await db.Database.ExecuteSqlAsync($"DELETE FROM daily.challenges WHERE date = {day}", ct);
            return Results.Ok();
        });

        // Connecte le navigateur appelant comme un compte lié admin dédié aux tests (créé au besoin), par le chemin du dev-login.
        e2e.MapPost("/login-as-admin", async (AccountSignIn accountSignIn, InSecondsDbContext db, CancellationToken ct) =>
        {
            var plan = await accountSignIn.PrepareAsync(AdminEmail, AdminPseudo, ct);
            // Après un reset, le cache de validation (une minute) peut encore croire à l'ancien joueur du cookie : il n'existe plus.
            if (plan.GuestToConvert is { } guest && !await db.Set<Player>().AnyAsync(p => p.Id == guest, ct))
                plan = plan with { GuestToConvert = null, PreviousDeviceSession = null };
            if (plan.PseudoTaken)
                return Results.Conflict();

            // Hors de Wolverine : pas de transaction automatique, et le gel offert à la création du compte prend un verrou qui en exige une.
            // Le compte doit exister avant d'être promu.
            await using var transaction = await db.Database.BeginTransactionAsync(ct);
            var result = await accountSignIn.ExecuteAsync(plan, ct);
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
            // Les droits sont relus en base à chaque validation de session (cache d'une minute) ; la session vient d'être créée : aucune
            // validation périmée n'est en cache, la requête suivante voit déjà le rôle admin (le droit players.admin).
            await db.Database.ExecuteSqlAsync(
                $"INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ({result.PlayerId}, 'players.admin', now()) ON CONFLICT (player_id, key) DO NOTHING", ct);
            return Results.Ok();
        });

        // Pose directement l'état de série d'un joueur (valeurs brutes de daily.streaks) : les états du gel de série (protégée, perdue, palier) se
        // testent sans simuler des jours de jeu. `lastPlayedDaysAgo` : 1 = hier ; vide = jamais joué.
        e2e.MapPost("/set-streak", async (SetStreakRequest request, InSecondsDbContext db, IGameCalendar calendar, CancellationToken ct) =>
        {
            if (!await db.Set<Player>().AnyAsync(p => p.Id == request.PlayerId, ct))
                return Results.NotFound();
            DateOnly? lastPlayed = request.LastPlayedDaysAgo is { } daysAgo ? calendar.Today.AddDays(-daysAgo) : null;
            await db.Database.ExecuteSqlAsync($"""
                INSERT INTO daily.streaks (player_id, current_streak, last_played_date, freezes)
                VALUES ({request.PlayerId}, {request.Streak}, {lastPlayed}, {(short)request.Freezes})
                ON CONFLICT (player_id) DO UPDATE
                SET current_streak = EXCLUDED.current_streak, last_played_date = EXCLUDED.last_played_date, freezes = EXCLUDED.freezes
                """, ct);
            return Results.Ok();
        });

        // Le sas « À valider » n'a plus de route d'import : met ces candidats en attente et lance leur lecture chez le faux Deezer (en arrière-plan).
        e2e.MapPost("/seed-candidates", async (SeedCandidatesRequest request, InSecondsDbContext db, IMessageBus bus, TimeProvider time, CancellationToken ct) =>
        {
            var now = time.GetUtcNow();
            var candidates = request.Items.Select(i => Candidate.Create(i.DeezerTrackId, i.Priority, now)).ToList();
            db.AddRange(candidates);
            await db.SaveChangesAsync(ct);
            await bus.PublishAsync(new ReadCandidates([.. candidates.Select(c => c.Id)]));
            return Results.Ok(new SeedResponse(candidates.Count));
        });

        // Les interrupteurs de YouTube (aucun écran ne les écrit : lecture seule dans Sources). Fermés par défaut, et `reset` ne touche pas aux réglages :
        // un test qui les ouvre les referme à la fin.
        e2e.MapPost("/youtube-settings", async (YoutubeSettingsRequest request, SettingsStore settings, CancellationToken ct) =>
        {
            await settings.SetAsync($"{ClipSearchOptions.Section}:{nameof(ClipSearchOptions.Enabled)}", request.Enabled, ct);
            await settings.SetAsync($"{ClipSearchOptions.Section}:{nameof(ClipSearchOptions.FindClipsEnabled)}", request.FindClipsEnabled, ct);
            return Results.NoContent();
        });

        // Ouvre ou ferme le live (fermé par défaut), avec un compte à rebours court pour que la spec n'attende pas.
        e2e.MapPost("/live-settings", async (LiveSettingsRequest request, SettingsStore settings, CancellationToken ct) =>
        {
            await settings.SetAsync($"{LiveOptions.Section}:{nameof(LiveOptions.PauseSeconds)}", request.PauseSeconds, ct);
            await settings.SetAsync($"{LiveOptions.Section}:{nameof(LiveOptions.Enabled)}", request.Enabled, ct);
            await settings.SetAsync($"{LiveOptions.Section}:{nameof(LiveOptions.PushEnabled)}", request.PushEnabled, ct);
            return Results.NoContent();
        });

        // Le morceau en cours du live (tiré au hasard) : la spec ne peut pas en connaître la réponse autrement.
        e2e.MapGet("/live-track", (LiveStation station) =>
            station.Look((train, _, _) => train.Stop?.Track.Names) is { } names ? Results.Ok(new LiveTrackAnswer(names.Artist, names.Title)) : Results.NotFound());

        // Le journal des vérifications d'une playlist, avec des valeurs fictives : une lecture de la source (un titre de plus, un devenu muet), puis une vérification
        // des extraits (un redevenu jouable). Le défi de la playlist est créé par l'API des playlists, avec le faux Deezer.
        e2e.MapPost("/seed-playlist-journal", async (SeedPlaylistJournalRequest request, IRefreshJournal journal, TimeProvider time, CancellationToken ct) =>
        {
            var now = time.GetUtcNow();
            await journal.RecordAsync(new RefreshRunEntry(request.PlaylistId, RefreshScope.Source, now.AddHours(-30), Forced: false, Gone: false, 12, 13, 12, 12, 0, 1,
                [new RefreshChangeEntry(5001, "Artiste fictif", "Titre devenu muet", RefreshChangeKind.TurnedSilent)]), ct);
            await journal.RecordAsync(new RefreshRunEntry(request.PlaylistId, RefreshScope.Pool, now.AddHours(-2), Forced: true, Gone: false, null, null, 11, 12, 1, 0,
                [new RefreshChangeEntry(5001, "Artiste fictif", "Titre devenu muet", RefreshChangeKind.PlayableAgain)]), ct);
            return Results.NoContent();
        });

        // Des remplacements automatiques à relire (écran « Remplacements ») : des originaux sans extrait chez le faux Deezer, remplacés par des morceaux de sa fausse
        // playlist. Aucun écran ne les crée : le moteur le fait en arrière-plan, à partir des playlists.
        e2e.MapPost("/seed-substitutions", async (SeedSubstitutionsRequest request, InSecondsDbContext db, TimeProvider time, CancellationToken ct) =>
        {
            var now = time.GetUtcNow();
            var rows = Enumerable.Range(0, request.Count).Select(i => DeezerSubstitution.Create(
                FakeDeezerHandler.NoPreviewFrom + i, "Artiste d'origine", $"Titre muet {i + 1}", 200,
                FakeDeezerHandler.PlaylistFirstTrackId + i, "E2E Artist", $"E2E Track {FakeDeezerHandler.PlaylistFirstTrackId + i}", null, 200,
                null, InSeconds.Api.Modules.Catalogue.Contracts.SubstitutionKind.CloseVersion, SubstitutionOrigin.DeezerPlaylist, now.AddMinutes(-i))).ToList();
            db.AddRange(rows);
            await db.SaveChangesAsync(ct);
            return Results.Ok(new SeedResponse(rows.Count));
        });

        // Dernier email envoyé à une adresse (lien de connexion, confirmation de changement d'email).
        e2e.MapGet("/last-email", (string to, string? containing, CapturingEmailSender emails) =>
            emails.LastTo(to, containing) is { } email ? Results.Ok(email) : Results.NotFound());

        // Le contenu de la dernière notification « envoyée » (404 sans envoi).
        e2e.MapGet("/last-push", (FakePushSender push) =>
            push.LastPayload is { } payload ? Results.Text(payload, "application/json") : Results.NotFound());

        // Lève une exception non gérée : le gestionnaire d'erreurs de l'API doit répondre 500 avec un code d'erreur (traceId) lisible
        // (E2E `error-reporting`).
        e2e.MapGet("/throw", () =>
        {
            throw new InvalidOperationException("Exception de test (e2e/throw)");
        });

        return routes;
    }

    private static async Task<IReadOnlyList<string>> ResetAsync(
        DatabaseResetter resetter, CapturingEmailSender emails, FakeDeezerState deezer, FakeYouTubeState youtube, VideoDetailsStore videoStore, SearchQuotaGate quotaGate, DeezerCache deezerCache,
        IPlaylistCacheStore cacheStore, CancellationToken ct)
    {
        var schemas = await resetter.ResetAsync(ct);
        emails.Clear();
        deezer.Reset();
        youtube.Reset();
        // Les lectures de vidéos et le compteur de quota d'un test ne doivent pas survivre au suivant (les formes d'onde et Deezer suivent la même règle).
        videoStore.Clear();
        quotaGate.Reset();
        deezerCache.Clear();
        await cacheStore.ClearAsync(ct);
        return schemas;
    }

}

public sealed record ResetResponse(IReadOnlyList<string> Schemas);

public sealed record SeedResponse(int Added);

public sealed record SeedCandidateItem(long DeezerTrackId, string? Priority = null);

public sealed record SeedCandidatesRequest(IReadOnlyList<SeedCandidateItem> Items);

/// <summary>Les interrupteurs de YouTube (<c>Catalogue:Youtube:Enabled</c> et <c>FindClipsEnabled</c>).</summary>
public sealed record YoutubeSettingsRequest(bool Enabled, bool FindClipsEnabled);

public sealed record LiveTrackAnswer(string Artist, string Title);

public sealed record LiveSettingsRequest(bool Enabled, int PauseSeconds, bool PushEnabled = false);

public sealed record SeedPlaylistJournalRequest(long PlaylistId);

public sealed record SeedSubstitutionsRequest(int Count);

public sealed record SetStreakRequest(Guid PlayerId, int Streak, int? LastPlayedDaysAgo, int Freezes);

public sealed record GenerateTodayResponse(bool Created, int Tracks);

