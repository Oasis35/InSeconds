using Npgsql;

namespace InSeconds.Api.Infrastructure.Persistence;

/// <summary>
/// Les clés des verrous consultatifs **de session** (un seul entier de 64 bits), tenus le temps d'un traitement long par une connexion à part.
/// Un verrou de session à clé unique ne croise jamais les verrous à deux entiers des modules (un par transaction : `*LockNamespace`), mais deux
/// verrous de session ne doivent jamais partager une clé (<c>AdvisoryLockKeysTests</c>).
/// </summary>
public static class SessionLockKeys
{
    /// <summary>Le calcul des formes d'onde (le numéro du ticket, 474).</summary>
    public const long Waveform = 474;

    /// <summary>« Tout recalculer » des statistiques des jours (« DSTARALL »).</summary>
    public const long DayStatsRecomputeAll = 0x44_53_54_41_52_41_4C_4C;
}

/// <summary>
/// Un verrou consultatif PostgreSQL de session, pris sur une connexion à part. **Le déverrouillage est toujours explicite** : Npgsql ne
/// réinitialise une connexion rendue au pool qu'à sa réutilisation, donc fermer la connexion seule laisserait le verrou tenu par la connexion
/// qui dort au pool (le traitement suivant se croirait occupé).
/// </summary>
internal static class SessionAdvisoryLock
{
    /// <summary>Prend le verrou sans attendre ; <c>null</c> s'il est déjà tenu ailleurs. À libérer par <c>DisposeAsync</c>.</summary>
    public static async Task<IAsyncDisposable?> TryAcquireAsync(string? connectionString, long key, CancellationToken ct)
    {
        var connection = new NpgsqlConnection(connectionString);
        try
        {
            await connection.OpenAsync(ct);
            await using var command = new NpgsqlCommand("SELECT pg_try_advisory_lock(@key)", connection);
            command.Parameters.AddWithValue("key", key);
            if ((bool)(await command.ExecuteScalarAsync(ct))!)
                return new Held(connection, key);
        }
        catch
        {
            await connection.DisposeAsync();
            throw;
        }

        await connection.DisposeAsync();
        return null;
    }

    private sealed class Held(NpgsqlConnection connection, long key) : IAsyncDisposable
    {
        public async ValueTask DisposeAsync()
        {
            try
            {
                await using var command = new NpgsqlCommand("SELECT pg_advisory_unlock(@key)", connection);
                command.Parameters.AddWithValue("key", key);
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
