using InSeconds.Api.Modules.Catalogue.Domain;
using Microsoft.Extensions.DependencyInjection;
using static InSeconds.IntegrationTests.Catalogue.CatalogueApi;

namespace InSeconds.IntegrationTests.Catalogue;

/// <summary>
/// Les colonnes YouTube du candidat et les lectures du store qui les servent : qui reste à traiter, ce qu'une passe enregistre sans jamais écraser
/// un identifiant posé entre-temps, et la seule donnée YouTube gardée en base (piège 56).
/// </summary>
public class CandidateClipsTests(PostgresFixture postgres) : IAsyncLifetime
{
    private static readonly DateTimeOffset Now = new(2026, 12, 9, 12, 0, 0, TimeSpan.Zero);

    private CatalogueApi _app = null!;

    public async ValueTask InitializeAsync()
    {
        _app = CatalogueApi.Create(await postgres.CreateDatabaseAsync());
        _ = _app.Api.Server;
    }

    public ValueTask DisposeAsync() => _app.DisposeAsync();

    private Task<int> InsertAsync(long deezerId, string status = "1", int? rank = null, string? videoId = null, int? state = null, int attempts = 0,
        string? checkedAt = null, string? dismissedAt = null, string? addRequestedAt = null)
    {
        var sql = "INSERT INTO catalogue.candidates (id, deezer_track_id, status, artist, title, rank, preview_status, created_at, " +
                  "youtube_video_id, youtube_state, youtube_search_attempts, youtube_checked_at, dismissed_at, add_requested_at) " +
                  $"VALUES (nextval('catalogue.candidates_hilo'), {deezerId}, {status}, 'Artiste {deezerId}', 'Titre {deezerId}', {rank?.ToString() ?? "NULL"}, 1, now(), " +
                  $"{(videoId is null ? "NULL" : $"'{videoId}'")}, {state?.ToString() ?? "NULL"}, {attempts}, {checkedAt ?? "NULL"}, " +
                  $"{dismissedAt ?? "NULL"}, {addRequestedAt ?? "NULL"}) RETURNING id";
        return _app.Api.ScalarAsync<int>(sql)!;
    }

    private async Task<T> WithStoreAsync<T>(Func<ICandidateStore, Task<T>> action)
    {
        using var scope = _app.Api.Services.CreateScope();
        return await action(scope.ServiceProvider.GetRequiredService<ICandidateStore>());
    }

    private Task<string?> VideoIdAsync(int id) => _app.Api.ScalarAsync<string?>($"SELECT youtube_video_id FROM catalogue.candidates WHERE id = {id}");

    private Task<short?> StateAsync(int id) => _app.Api.ScalarAsync<short?>($"SELECT youtube_state FROM catalogue.candidates WHERE id = {id}");

    private Task<short> AttemptsAsync(int id) => _app.Api.ScalarAsync<short>($"SELECT youtube_search_attempts FROM catalogue.candidates WHERE id = {id}");

    [Fact]
    public async Task ListClipTargets_NeRendQueLesCandidatsATraiter_DansLOrdreDuRang()
    {
        var low = await InsertAsync(1, rank: 100);
        var high = await InsertAsync(2, rank: 900);
        var noRank = await InsertAsync(3);
        await InsertAsync(4, rank: 500, dismissedAt: "now()");
        await InsertAsync(5, status: "0", rank: 500);
        await InsertAsync(6, rank: 500, videoId: "abcdefghijk", state: 0);
        await InsertAsync(7, rank: 500, state: 3);
        await InsertAsync(8, rank: 500, addRequestedAt: "now()");
        var staleAdd = await InsertAsync(9, rank: 50, addRequestedAt: "now() - interval '1 hour'");

        var targets = await WithStoreAsync(s => s.ListClipTargetsAsync(100, DateTimeOffset.UtcNow, Ct));

        Assert.Equal([high, low, staleAdd, noRank], targets.Select(t => t.CandidateId));
        Assert.Equal("Artiste 2", targets[0].Artist);
        Assert.Equal("Titre 2", targets[0].Title);
    }

    [Fact]
    public async Task ListClipTargets_RespecteLaLimite()
    {
        var high = await InsertAsync(1, rank: 900);
        await InsertAsync(2, rank: 100);

        var targets = await WithStoreAsync(s => s.ListClipTargetsAsync(1, DateTimeOffset.UtcNow, Ct));

        Assert.Equal([high], targets.Select(t => t.CandidateId));
    }

    [Fact]
    public async Task ListClipTargets_RendUnMissingDeHuitJoursAUnEssai_PasADeuxEssaisNiDeTroisJours()
    {
        var retry = await InsertAsync(1, state: 2, attempts: 1, checkedAt: "now() - interval '8 days'");
        await InsertAsync(2, state: 2, attempts: 2, checkedAt: "now() - interval '8 days'");
        await InsertAsync(3, state: 2, attempts: 1, checkedAt: "now() - interval '3 days'");

        var targets = await WithStoreAsync(s => s.ListClipTargetsAsync(100, DateTimeOffset.UtcNow, Ct));

        Assert.Equal([retry], targets.Select(t => t.CandidateId));
    }

    [Fact]
    public async Task ListClipTargets_LesNeufsPassentAvantLesMissingAretenter_CommeLaLimite()
    {
        var retryHigh = await InsertAsync(1, rank: 900, state: 2, attempts: 1, checkedAt: "now() - interval '8 days'");
        var freshLow = await InsertAsync(2, rank: 100);
        var freshHigh = await InsertAsync(3, rank: 500);
        var retryLow = await InsertAsync(4, rank: 50, state: 2, attempts: 1, checkedAt: "now() - interval '8 days'");

        var all = await WithStoreAsync(s => s.ListClipTargetsAsync(100, DateTimeOffset.UtcNow, Ct));
        var limited = await WithStoreAsync(s => s.ListClipTargetsAsync(2, DateTimeOffset.UtcNow, Ct));

        Assert.Equal([freshHigh, freshLow, retryHigh, retryLow], all.Select(t => t.CandidateId));
        Assert.Equal([freshHigh, freshLow], limited.Select(t => t.CandidateId));
    }

    [Fact]
    public async Task FindClipTargets_NeRendQueLesCandidatsSansIdentifiantNiEtat()
    {
        var fresh = await InsertAsync(1);
        var withVideo = await InsertAsync(2, videoId: "abcdefghijk", state: 0);
        var missing = await InsertAsync(3, state: 2);

        var targets = await WithStoreAsync(s => s.FindClipTargetsAsync([fresh, withVideo, missing], Ct));

        Assert.Equal([fresh], targets.Select(t => t.CandidateId));
    }

    [Fact]
    public async Task CountClipTargets_CompteLesCandidatsDeLaListe()
    {
        await InsertAsync(1);
        await InsertAsync(2, state: 2, attempts: 1, checkedAt: "'2000-01-01'");
        await InsertAsync(3, state: 3);

        Assert.Equal(2, await WithStoreAsync(s => s.CountClipTargetsAsync(Ct)));
    }

    [Fact]
    public async Task SaveClipResults_EnregistreLesAutres_MemeSiUnCandidatEstSupprimeEntreTemps()
    {
        var found = await InsertAsync(1);
        var missing = await InsertAsync(2);
        var ambiguous = await InsertAsync(3);

        await WithStoreAsync(async s =>
        {
            await s.SaveClipResultsAsync(
            [
                new ClipResult(found, ClipState.Found, "abcdefghijk"),
                new ClipResult(999999, ClipState.Found, "zzzzzzzzzzz"),
                new ClipResult(missing, ClipState.Missing, null),
                new ClipResult(ambiguous, ClipState.Ambiguous, "ambiguous_1"),
            ], Now, Ct);
            return 0;
        });

        Assert.Equal("abcdefghijk", await VideoIdAsync(found));
        Assert.Equal((short)ClipState.Found, await StateAsync(found));
        Assert.Equal((short)1, await AttemptsAsync(found));
        Assert.Null(await VideoIdAsync(missing));
        Assert.Equal((short)ClipState.Missing, await StateAsync(missing));
        Assert.Equal("ambiguous_1", await VideoIdAsync(ambiguous));
        Assert.Equal((short)ClipState.Ambiguous, await StateAsync(ambiguous));
        Assert.Equal(Now.UtcDateTime, await _app.Api.ScalarAsync<DateTime>($"SELECT youtube_checked_at FROM catalogue.candidates WHERE id = {found}"));
    }

    [Fact]
    public async Task SaveClipResults_NEcrasePasUnIdentifiantPoseEntreTemps()
    {
        var posed = await InsertAsync(1, videoId: "abcdefghijk", state: 0);

        await WithStoreAsync(async s =>
        {
            await s.SaveClipResultsAsync([new ClipResult(posed, ClipState.Found, "zzzzzzzzzzz")], Now, Ct);
            return 0;
        });

        Assert.Equal("abcdefghijk", await VideoIdAsync(posed));
        Assert.Equal((short)0, await AttemptsAsync(posed));
    }

    [Fact]
    public async Task SaveClipResults_UnMissingRetenteCompteUnEssaiDePlus()
    {
        var id = await InsertAsync(1, state: 2, attempts: 1, checkedAt: "now() - interval '8 days'");

        await WithStoreAsync(async s =>
        {
            await s.SaveClipResultsAsync([new ClipResult(id, ClipState.Missing, null)], Now, Ct);
            return 0;
        });

        Assert.Equal((short)2, await AttemptsAsync(id));
    }

    [Fact]
    public async Task ListClipsToCheck_RendLesIdentifiantsPasVerifiesDepuisLaDate()
    {
        var old = await InsertAsync(1, videoId: "abcdefghijk", state: 0, checkedAt: "now() - interval '8 days'");
        var never = await InsertAsync(2, videoId: "bcdefghijkl", state: 0);
        await InsertAsync(3, videoId: "cdefghijklm", state: 0, checkedAt: "now() - interval '1 day'");
        await InsertAsync(4, state: 2, checkedAt: "now() - interval '9 days'");

        var checks = await WithStoreAsync(s => s.ListClipsToCheckAsync(DateTimeOffset.UtcNow.AddDays(-7), Ct));

        Assert.Equal([(old, "abcdefghijk"), (never, "bcdefghijkl")], checks.OrderBy(c => c.CandidateId).Select(c => (c.CandidateId, c.VideoId)));
    }

    [Fact]
    public async Task MarkClipsChecked_NoteLaDateDeVerification()
    {
        var id = await InsertAsync(1, videoId: "abcdefghijk", state: 0);

        await WithStoreAsync(async s =>
        {
            await s.MarkClipsCheckedAsync([new ClipCheck(id, "abcdefghijk")], Now, Ct);
            return 0;
        });

        Assert.Equal(Now.UtcDateTime, await _app.Api.ScalarAsync<DateTime>($"SELECT youtube_checked_at FROM catalogue.candidates WHERE id = {id}"));
    }

    [Fact]
    public async Task MarkClipsChecked_ClipChangeDepuisLaLecture_NeTouchePas()
    {
        var id = await InsertAsync(1, videoId: "abcdefghijk", state: 0);

        await WithStoreAsync(async s =>
        {
            await s.MarkClipsCheckedAsync([new ClipCheck(id, "autreIdentif")], Now, Ct);
            return 0;
        });

        Assert.NotEqual(Now.UtcDateTime, await _app.Api.ScalarAsync<DateTime>($"SELECT coalesce(youtube_checked_at, '2000-01-01') FROM catalogue.candidates WHERE id = {id}"));
    }

    [Fact]
    public async Task ClearGoneClips_ClipChangeDepuisLaLecture_NEffacePasLeNouveau()
    {
        var id = await InsertAsync(1, videoId: "bcdefghijkl", state: 0);

        await WithStoreAsync(async s =>
        {
            await s.ClearGoneClipsAsync([new ClipCheck(id, "abcdefghijk")], Ct);
            return 0;
        });

        Assert.Equal("bcdefghijkl", await VideoIdAsync(id));
        Assert.Equal((short?)0, await StateAsync(id));
    }

    [Fact]
    public async Task ClearGoneClips_EffaceIdentifiantEtEtat_PourLesSeulsCandidatsDonnes()
    {
        var gone = await InsertAsync(1, videoId: "abcdefghijk", state: 0);
        var kept = await InsertAsync(2, videoId: "bcdefghijkl", state: 0);

        await WithStoreAsync(async s =>
        {
            await s.ClearGoneClipsAsync([new ClipCheck(gone, "abcdefghijk")], Ct);
            return 0;
        });

        Assert.Null(await VideoIdAsync(gone));
        Assert.Null(await StateAsync(gone));
        Assert.Equal("bcdefghijkl", await VideoIdAsync(kept));
    }

    [Fact]
    public async Task Piege56_AucuneDonneeYouTubeEnBaseHorsIdentifiant()
    {
        var columns = await ColumnsAsync("catalogue", "candidates");
        Assert.Equal(
            ["youtube_checked_at", "youtube_search_attempts", "youtube_state", "youtube_video_id"],
            columns.Where(c => c.Contains("youtube", StringComparison.Ordinal)).Order(StringComparer.Ordinal));

        // La durée de Deezer (tâche 1, et celles des deux morceaux d'un remplacement d'extrait) est une donnée de Deezer : elle n'entre pas dans cette garde.
        string[] deezerDurations = ["duration_seconds", "original_duration_seconds", "replacement_duration_seconds"];
        var suspect = (await ColumnsAsync("catalogue", null))
            .Where(c => !deezerDurations.Contains(c))
            .Where(c => c.Contains("views", StringComparison.Ordinal) || c.Contains("view_count", StringComparison.Ordinal) || c.Contains("channel", StringComparison.Ordinal)
                || c.Contains("duration", StringComparison.Ordinal) || c.Contains("video_title", StringComparison.Ordinal)
                || c.Contains("youtube_title", StringComparison.Ordinal))
            .ToList();
        Assert.Empty(suspect);
    }

    private async Task<List<string>> ColumnsAsync(string schema, string? table)
    {
        var filter = table is null ? string.Empty : $" AND table_name = '{table}'";
        var joined = await _app.Api.ScalarAsync<string>(
            $"SELECT COALESCE(string_agg(column_name, ',' ORDER BY column_name), '') FROM information_schema.columns WHERE table_schema = '{schema}'{filter}");
        return (joined ?? string.Empty).Split(',', StringSplitOptions.RemoveEmptyEntries).ToList();
    }
}
