using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Daily.Application;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace InSeconds.Api.Modules.Daily.Persistence;

/// <summary>Le verrou consultatif PostgreSQL de <see cref="IDayStatsRecomputeLock"/>.</summary>
public sealed class PostgresDayStatsRecomputeLock(InSecondsDbContext db) : IDayStatsRecomputeLock
{
    /// <summary>
    /// La clé du verrou (« DSTARALL »). Un verrou consultatif à clé unique de 64 bits ne croise jamais les verrous à deux entiers
    /// (<see cref="EfDailyStore.LockDayStatsAsync"/>, un par défi) : celui-ci ne protège que le « tout recalculer » lui-même.
    /// </summary>
    private const long Key = 0x44_53_54_41_52_41_4C_4C;

    public async Task<IAsyncDisposable?> TryAcquireAsync(CancellationToken ct)
    {
        var connection = new NpgsqlConnection(db.Database.GetConnectionString());
        try
        {
            await connection.OpenAsync(ct);
            await using var command = new NpgsqlCommand("SELECT pg_try_advisory_lock(@key)", connection);
            command.Parameters.AddWithValue("key", Key);
            if ((bool)(await command.ExecuteScalarAsync(ct))!)
                return new Held(connection);
        }
        catch
        {
            await connection.DisposeAsync();
            throw;
        }

        await connection.DisposeAsync();
        return null;
    }

    private sealed class Held(NpgsqlConnection connection) : IAsyncDisposable
    {
        public async ValueTask DisposeAsync()
        {
            // Npgsql ne réinitialise une connexion rendue au pool qu'à sa réutilisation : sans ce déverrouillage explicite, le verrou de session
            // resterait tenu par la connexion qui dort au pool, et le « tout recalculer » suivant recevrait un 409. Une connexion déjà coupée a
            // perdu son verrou avec elle.
            try
            {
                await using var command = new NpgsqlCommand("SELECT pg_advisory_unlock(@key)", connection);
                command.Parameters.AddWithValue("key", Key);
                await command.ExecuteScalarAsync(CancellationToken.None);
            }
            catch (Exception ex) when (ex is NpgsqlException or InvalidOperationException)
            {
                // Rien à défaire : la connexion est morte, son verrou de session est tombé avec elle.
            }
            finally
            {
                await connection.DisposeAsync();
            }
        }
    }
}
