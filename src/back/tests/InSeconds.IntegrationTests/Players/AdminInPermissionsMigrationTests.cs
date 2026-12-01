using InSeconds.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;

namespace InSeconds.IntegrationTests.Players;

/// <summary>
/// La migration <c>AdminInPermissions</c> copie chaque compte admin (<c>is_admin</c>) vers le droit <c>players.admin</c> avant de supprimer la
/// colonne, et le retour arrière refait la colonne depuis les droits. Joué sur une base migrée jusqu'à la migration d'avant, remplie, puis
/// migrée jusqu'au bout, puis ramenée en arrière.
/// </summary>
public class AdminInPermissionsMigrationTests(PostgresFixture postgres)
{
    private const string MigrationBefore = "20261201094111_AccountPermissions";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task LesAdmins_PassentDansLaTableDeDroits_PuisLaColonneDisparait_EtLeRetourArriereLaRefait()
    {
        var connectionString = await postgres.CreateEmptyDatabaseAsync();
        var options = DatabaseServiceCollectionExtensions.Configure(new DbContextOptionsBuilder<InSecondsDbContext>(), connectionString);
        await using var db = new InSecondsDbContext((DbContextOptions<InSecondsDbContext>)options.Options);
        var migrator = db.GetService<IMigrator>();
        await migrator.MigrateAsync(MigrationBefore, Ct);

        var (boss, member, tester) = (Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid());
        await ExecuteAsync(connectionString, $"""
            INSERT INTO players.players (id, created_at) VALUES ('{boss}', now()), ('{member}', now()), ('{tester}', now());
            INSERT INTO players.accounts (player_id, email, pseudo, is_admin) VALUES
                ('{boss}', 'boss@example.com', 'Boss', true), ('{member}', 'member@example.com', 'Membre', false), ('{tester}', 'tester@example.com', 'Testeur', true);
            INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{tester}', 'players.tester', now());
            """);

        await migrator.MigrateAsync(cancellationToken: Ct);

        Assert.Equal(new[] { boss, tester }.Order().ToArray(), await AdminsAsync(connectionString));
        // Le droit déjà là n'est pas touché.
        Assert.Equal(1L, await ScalarAsync(connectionString, $"SELECT count(*) FROM players.account_permissions WHERE player_id = '{tester}' AND key = 'players.tester'"));
        Assert.Equal(0L, await ScalarAsync(connectionString, "SELECT count(*) FROM information_schema.columns WHERE table_schema = 'players' AND table_name = 'accounts' AND column_name = 'is_admin'"));

        await migrator.MigrateAsync(MigrationBefore, Ct);

        Assert.Equal(2L, await ScalarAsync(connectionString, "SELECT count(*) FROM players.accounts WHERE is_admin"));
        Assert.Equal(1L, await ScalarAsync(connectionString, $"SELECT count(*) FROM players.accounts WHERE is_admin AND player_id = '{boss}'"));
        Assert.Equal(0L, await ScalarAsync(connectionString, "SELECT count(*) FROM players.account_permissions WHERE key = 'players.admin'"));
        Assert.Equal(1L, await ScalarAsync(connectionString, $"SELECT count(*) FROM players.account_permissions WHERE player_id = '{tester}' AND key = 'players.tester'"));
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

    private static async Task<Guid[]> AdminsAsync(string connectionString)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync(Ct);
        await using var command = new NpgsqlCommand("SELECT player_id FROM players.account_permissions WHERE key = 'players.admin'", connection);
        await using var reader = await command.ExecuteReaderAsync(Ct);
        var ids = new List<Guid>();
        while (await reader.ReadAsync(Ct))
            ids.Add(reader.GetGuid(0));
        return [.. ids.Order()];
    }
}
