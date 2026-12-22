using InSeconds.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>
/// La migration <c>NeutralPlaylistOrigin</c> renomme <c>spotify_playlist_id</c> en <c>origin_reference</c> et en refait le lien canonique de la playlist
/// (pour que « Tirer 5 autres » relise les défis déjà créés) ; le retour arrière retrouve l'identifiant nu. Joué sur une base migrée jusqu'à la migration
/// d'avant, remplie, puis migrée jusqu'à cette migration, puis ramenée en arrière.
/// </summary>
public class NeutralPlaylistOriginMigrationTests(PostgresFixture postgres)
{
    private const string MigrationBefore = "20261210183821_AddPlaylistChallengeHandMade";

    // Jusqu'à cette migration seulement, pas jusqu'au bout : une migration plus récente (la purge du mode playlist) viderait les lignes que le test relit.
    private const string MigrationTested = "20261210194942_NeutralPlaylistOrigin";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task LIdentifiantSpotify_DevientLeLienCanonique_EtLeRetourArriereRetrouveLIdentifiant()
    {
        var connectionString = await postgres.CreateEmptyDatabaseAsync();
        var options = DatabaseServiceCollectionExtensions.Configure(new DbContextOptionsBuilder<InSecondsDbContext>(), connectionString);
        await using var db = new InSecondsDbContext((DbContextOptions<InSecondsDbContext>)options.Options);
        var migrator = db.GetService<IMigrator>();
        await migrator.MigrateAsync(MigrationBefore, Ct);

        var creator = Guid.NewGuid();
        await ExecuteAsync(connectionString, $"""
            INSERT INTO players.players (id, created_at) VALUES ('{creator}', now());
            INSERT INTO playlists.playlist_challenges (id, code, creator_id, playlist_id, playlist_title, seed, created_at, spotify_playlist_id) VALUES
                (1, 'AAAAAAAA', '{creator}', -1, 'Spotify', 1, now(), '37i9dQZF1DX8a1tdzq5tbM'),
                (2, 'BBBBBBBB', '{creator}', 1, 'Deezer', 2, now(), NULL);
            """);

        await migrator.MigrateAsync(MigrationTested, Ct);

        Assert.Equal("https://open.spotify.com/playlist/37i9dQZF1DX8a1tdzq5tbM", await ReferenceAsync(connectionString, 1));
        Assert.Null(await ReferenceAsync(connectionString, 2));

        await migrator.MigrateAsync(MigrationBefore, Ct);

        Assert.Equal("37i9dQZF1DX8a1tdzq5tbM", await ScalarAsync(connectionString, "SELECT spotify_playlist_id FROM playlists.playlist_challenges WHERE id = 1"));
        Assert.Null(await ScalarAsync(connectionString, "SELECT spotify_playlist_id FROM playlists.playlist_challenges WHERE id = 2"));
    }

    private static Task<object?> ReferenceAsync(string connectionString, int id) =>
        ScalarAsync(connectionString, $"SELECT origin_reference FROM playlists.playlist_challenges WHERE id = {id}");

    private static async Task ExecuteAsync(string connectionString, string sql)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync(Ct);
        await using var command = new NpgsqlCommand(sql, connection);
        await command.ExecuteNonQueryAsync(Ct);
    }

    private static async Task<object?> ScalarAsync(string connectionString, string sql)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync(Ct);
        await using var command = new NpgsqlCommand(sql, connection);
        var value = await command.ExecuteScalarAsync(Ct);
        return value is DBNull ? null : value;
    }
}
