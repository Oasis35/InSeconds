using InSeconds.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;

namespace InSeconds.IntegrationTests.Daily;

/// <summary>
/// La migration <c>FigerLesReglesDuDefi</c> ajoute trois colonnes nullables à <c>daily.challenges</c> : les défis existants restent tels quels (règles
/// vides, les réglages en vigueur s'appliquent), et les contraintes refusent des règles à moitié écrites ou hors des bornes des réglages. Joué sur une
/// base migrée jusqu'à la migration d'avant, remplie, puis migrée jusqu'au bout.
/// </summary>
public class FigerLesReglesDuDefiMigrationTests(PostgresFixture postgres)
{
    private const string MigrationBefore = "20261216135559_GroupChallenges";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task LesDefisExistants_GardentDesReglesVides_EtLesContraintesRefusentLeReste()
    {
        var connectionString = await postgres.CreateEmptyDatabaseAsync();
        var options = DatabaseServiceCollectionExtensions.Configure(new DbContextOptionsBuilder<InSecondsDbContext>(), connectionString);
        await using var db = new InSecondsDbContext((DbContextOptions<InSecondsDbContext>)options.Options);
        var migrator = db.GetService<IMigrator>();
        await migrator.MigrateAsync(MigrationBefore, Ct);
        await ExecuteAsync(connectionString, "INSERT INTO daily.challenges (id, date, seed, origin) VALUES (1, '2026-12-01', 1, 1), (2, '2026-12-02', 2, NULL)");

        await migrator.MigrateAsync(cancellationToken: Ct);

        Assert.Equal(2L, await ScalarAsync(connectionString, "SELECT count(*) FROM daily.challenges WHERE retry_score_percent IS NULL AND hints_per_challenge IS NULL AND hint_unlock_seconds IS NULL"));
        // Toutes pleines : accepté.
        await ExecuteAsync(connectionString, "UPDATE daily.challenges SET retry_score_percent = 70, hints_per_challenge = 2, hint_unlock_seconds = '{1,3,5,10}' WHERE id = 1");
        // À moitié écrites, hors bornes : refusé.
        await Assert.ThrowsAsync<PostgresException>(() => ExecuteAsync(connectionString, "UPDATE daily.challenges SET retry_score_percent = 70 WHERE id = 2"));
        await Assert.ThrowsAsync<PostgresException>(() => ExecuteAsync(connectionString, "UPDATE daily.challenges SET retry_score_percent = 101, hints_per_challenge = 2, hint_unlock_seconds = '{1}' WHERE id = 2"));
        await Assert.ThrowsAsync<PostgresException>(() => ExecuteAsync(connectionString, "UPDATE daily.challenges SET retry_score_percent = 70, hints_per_challenge = 6, hint_unlock_seconds = '{1}' WHERE id = 2"));
        await Assert.ThrowsAsync<PostgresException>(() => ExecuteAsync(connectionString, "UPDATE daily.challenges SET retry_score_percent = 70, hints_per_challenge = 2, hint_unlock_seconds = '{1,2,3,4,5}' WHERE id = 2"));
    }

    private static async Task ExecuteAsync(string connectionString, string sql)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync(Ct);
        await using var command = new NpgsqlCommand(sql, connection);
        await command.ExecuteNonQueryAsync(Ct);
    }

    private static async Task<long> ScalarAsync(string connectionString, string sql)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync(Ct);
        await using var command = new NpgsqlCommand(sql, connection);
        return (long)(await command.ExecuteScalarAsync(Ct))!;
    }
}
