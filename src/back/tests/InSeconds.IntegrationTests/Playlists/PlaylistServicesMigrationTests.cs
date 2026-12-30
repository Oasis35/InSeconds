using InSeconds.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>Les playlists déjà supprimées par leur créateur gardent leur service quand la colonne arrive : seul le signe de leur identifiant le disait jusque-là.</summary>
public class PlaylistServicesMigrationTests(PostgresFixture postgres)
{
    private const string MigrationBefore = "20261230062756_KeepFirstAnswer";
    private const string MigrationTested = "20261230090526_PlaylistServices";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task UnePlaylistDejaSupprimee_GardeSonService_UneQuiSertEncoreNEnAPas()
    {
        var connectionString = await postgres.CreateEmptyDatabaseAsync();
        var options = DatabaseServiceCollectionExtensions.Configure(new DbContextOptionsBuilder<InSecondsDbContext>(), connectionString);
        await using var db = new InSecondsDbContext((DbContextOptions<InSecondsDbContext>)options.Options);
        var migrator = db.GetService<IMigrator>();
        await migrator.MigrateAsync(MigrationBefore, Ct);
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync(Ct);
        await using var insert = new NpgsqlCommand(
            "INSERT INTO playlists.playlist_sources (playlist_id, title, deleted_at) VALUES (-5, 'Spotify', now()), (5, 'Deezer', now()), (-6, NULL, NULL)", connection);
        await insert.ExecuteNonQueryAsync(Ct);

        await migrator.MigrateAsync(MigrationTested, Ct);

        await using var select = new NpgsqlCommand("SELECT string_agg(playlist_id || ':' || coalesce(service::text, '?'), ' ' ORDER BY playlist_id) FROM playlists.playlist_sources", connection);
        Assert.Equal("-6:? -5:2 5:1", await select.ExecuteScalarAsync(Ct));
    }
}
