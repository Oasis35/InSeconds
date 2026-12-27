using System.Net;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.IntegrationTests.Daily;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Npgsql;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>
/// Deux demandes en même temps sur la partie d'un défi playlist (double clic, deux onglets, réponse renvoyée après une coupure). Le test tient lui-même
/// le verrou que la route doit prendre, attend d'y voir les deux demandes, puis le libère : la concurrence est certaine, pas espérée.
/// </summary>
public class PlaySessionConcurrencyTests(PostgresFixture postgres) : IAsyncLifetime
{
    private readonly ScriptedPlaylistSource _deezer = new();
    private GameApi _game = null!;
    private Gamer _player = null!;
    private Gamer _other = null!;
    private string _code = null!;

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    public async ValueTask InitializeAsync()
    {
        _game = await GameApi.CreateAsync(
            await postgres.CreateDatabaseAsync(), tracks: 0, settings: new Dictionary<string, string> { ["Daily:RetryScorePercent"] = "0" },
            services =>
            {
                services.RemoveAll<IPlaylistSource>();
                services.AddSingleton<IPlaylistSource>(_deezer);
            });
        _player = await _game.NewPlayerAsync();
        _other = await _game.NewPlayerAsync("Bob");
        _code = await AddChallengeAsync((await _game.NewPlayerAsync("Alice")).Id);
        await _game.Api.ExecuteAsync("INSERT INTO catalogue.track_release_years (deezer_track_id, created_at) SELECT id, now() FROM generate_series(1, 2) AS id");
    }

    public ValueTask DisposeAsync() => _game.DisposeAsync();

    [Fact]
    public async Task DeuxDemarrages_NeCreentQuUnePartie()
    {
        // Le verrou consultatif du démarrage (« PLST » et le joueur), celui d'EfPlaySessionStore.LockPlayerStartAsync.
        var responses = await BothBlockedOnAsync(
            $"SELECT pg_advisory_xact_lock({0x50_4C_53_54}, hashtext('{_player.Id}'))", () => StartRawAsync(_player), () => StartRawAsync(_player));

        Assert.All(responses, r => Assert.Equal(HttpStatusCode.OK, r.StatusCode));
        var first = await ReadStartAsync(responses[0]);
        var second = await ReadStartAsync(responses[1]);
        Assert.Equal(first.SessionId, second.SessionId);
        Assert.Equal(1L, await _game.Api.ScalarAsync<long>($"SELECT count(*) FROM playlists.play_sessions WHERE player_id = '{_player.Id}'"));
    }

    [Fact]
    public async Task DeuxReponsesAuMemeMorceau_UneSeuleCompte()
    {
        var sessionId = (await ReadStartAsync(await StartRawAsync(_player))).SessionId;

        var responses = await BothBlockedOnAsync(
            RowLock(sessionId), () => AnswerAsync(_player, sessionId, 1), () => AnswerAsync(_player, sessionId, 1));

        Assert.Equal([HttpStatusCode.OK, HttpStatusCode.Conflict], responses.Select(r => r.StatusCode).Order());
        Assert.Equal(1L, await AnswersAsync(sessionId));
        var total = await _game.Api.ScalarAsync<int>($"SELECT total_score FROM playlists.play_sessions WHERE id = {sessionId}");
        Assert.Equal(total, await _game.Api.ScalarAsync<int>($"SELECT score::int FROM playlists.play_answers WHERE session_id = {sessionId}"));
    }

    [Fact]
    public async Task UneReponsePendantUnAbandon_EstRefusee()
    {
        var sessionId = (await ReadStartAsync(await StartRawAsync(_player))).SessionId;

        // L'abandon prend la file d'abord : la réponse doit l'attendre et trouver la partie close. Sans le verrou de ligne, elle lirait la partie encore en cours.
        var responses = await BothBlockedOnAsync(
            RowLock(sessionId),
            () => _player.Client.PostAsync($"/api/playlists/sessions/{sessionId}/abandon", null, Ct),
            () => AnswerAsync(_player, sessionId, 1),
            ordered: true);

        Assert.Equal([HttpStatusCode.NoContent, HttpStatusCode.Conflict], responses.Select(r => r.StatusCode));
        Assert.Equal(0L, await AnswersAsync(sessionId));
        Assert.Equal((short)PlayStatus.Abandoned, await _game.Api.ScalarAsync<short>($"SELECT status FROM playlists.play_sessions WHERE id = {sessionId}"));
    }

    [Fact]
    public async Task DeuxJoueursQuiRepondentEnMemeTemps_SurLeMemeDefi_PassentTousLesDeux()
    {
        var mine = (await ReadStartAsync(await StartRawAsync(_player))).SessionId;
        var theirs = (await ReadStartAsync(await StartRawAsync(_other))).SessionId;

        // Chaque réponse écrit aussi la date de dernière partie sur le défi : le test tient cette ligne.
        var responses = await BothBlockedOnAsync(
            $"SELECT 1 FROM playlists.playlist_challenges WHERE code = '{_code}' FOR UPDATE",
            () => AnswerAsync(_player, mine, 1), () => AnswerAsync(_other, theirs, 1));

        Assert.All(responses, r => Assert.Equal(HttpStatusCode.OK, r.StatusCode));
        Assert.Equal(1L, await AnswersAsync(mine));
        Assert.Equal(1L, await AnswersAsync(theirs));
    }

    private static string RowLock(int sessionId) => $"SELECT 1 FROM playlists.play_sessions WHERE id = {sessionId} FOR UPDATE";

    /// <summary>
    /// Prend le verrou, lance les deux demandes, attend de les voir toutes deux bloquées, libère, et rend leurs réponses. <paramref name="ordered"/> : la seconde
    /// n'est lancée qu'une fois la première en file, elle passera donc après.
    /// </summary>
    private async Task<HttpResponseMessage[]> BothBlockedOnAsync(
        string lockSql, Func<Task<HttpResponseMessage>> first, Func<Task<HttpResponseMessage>> second, bool ordered = false)
    {
        await using var connection = new NpgsqlConnection(_game.Api.ConnectionString);
        await connection.OpenAsync(Ct);
        await using var transaction = await connection.BeginTransactionAsync(Ct);
        await using (var command = new NpgsqlCommand(lockSql, connection, transaction))
            await command.ExecuteNonQueryAsync(Ct);

        var one = first();
        Task<HttpResponseMessage> two;
        try
        {
            if (ordered)
                await Waiting.LockWaitersAsync(_game.Api, 1, Ct);
            two = second();
            await Waiting.LockWaitersAsync(_game.Api, 2, Ct);
        }
        finally
        {
            await transaction.RollbackAsync(Ct);
        }

        return await Task.WhenAll(one, two);
    }

    private async Task<string> AddChallengeAsync(Guid creatorId)
    {
        using var scope = _game.Api.Services.CreateScope();
        var code = ChallengeCode.Generate();
        var tracks = Enumerable.Range(1, 2).Select(i => new PlaylistTrack(i, $"Artiste {i}", $"Titre {i}", $"Titre {i}", null)).ToList();
        scope.ServiceProvider.GetRequiredService<IChallengeStore>().Add(Challenge.Create(code, creatorId, 42, "Soirée", null, 7, tracks, new DateTimeOffset(2026, 12, 1, 0, 0, 0, TimeSpan.Zero)));
        await scope.ServiceProvider.GetRequiredService<InSeconds.Api.Infrastructure.Persistence.InSecondsDbContext>().SaveChangesAsync(Ct);
        return code;
    }

    private Task<HttpResponseMessage> StartRawAsync(Gamer gamer) => gamer.Client.PostAsync($"/api/playlists/{_code}/sessions", null, Ct);

    private static async Task<StartPlaylistSessionResponse> ReadStartAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<StartPlaylistSessionResponse>(Ct))!;
    }

    private static Task<HttpResponseMessage> AnswerAsync(Gamer gamer, int sessionId, int position) =>
        gamer.Client.PostAsJsonAsync($"/api/playlists/sessions/{sessionId}/answers", new SubmitPlaylistAnswer(position, 1m, $"Artiste {position}", $"Titre {position}"), Ct);

    private Task<long> AnswersAsync(int sessionId) => _game.Api.ScalarAsync<long>($"SELECT count(*) FROM playlists.play_answers WHERE session_id = {sessionId}");
}
