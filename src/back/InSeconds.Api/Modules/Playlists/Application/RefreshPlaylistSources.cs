using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Domain;
using Wolverine.Attributes;

namespace InSeconds.Api.Modules.Playlists.Application;

/// <summary>
/// Vérifier en arrière-plan une playlist Deezer déjà utilisée : sa taille annoncée et son accessibilité, par un seul appel (<c>GET /playlist/{id}</c>), hors
/// cache. Mis en file par l'ouverture de « Tes playlists » (<see cref="MyPlaylistsEndpoint"/>), un à la fois dans toute l'API (file locale <c>Sequential</c>) et
/// espacés de <see cref="PlaylistsRules.RefreshSpacing"/> : le quota de Deezer est partagé.
/// </summary>
public sealed record RefreshPlaylistSource(long PlaylistId);

/// <summary>
/// Le nombre de vérifications en attente dans toute l'API (mémoire, perdu au redémarrage sans conséquence : la liste remet en file à sa prochaine ouverture).
/// Plafonné par <see cref="PlaylistsRules.RefreshQueueMax"/> : une pointe d'ouvertures simultanées ne fait jamais de file sans fin.
/// </summary>
public sealed class PlaylistRefreshBacklog
{
    private int _pending;

    public int Pending => Volatile.Read(ref _pending);

    /// <summary>Réserve jusqu'à <paramref name="wanted"/> places sous le plafond <paramref name="max"/> ; rend le nombre obtenu (0 si la file est pleine).</summary>
    public int TryReserve(int wanted, int max)
    {
        while (true)
        {
            var current = Volatile.Read(ref _pending);
            var granted = Math.Clamp(max - current, 0, wanted);
            if (granted == 0 || Interlocked.CompareExchange(ref _pending, current + granted, current) == current)
                return granted;
        }
    }

    /// <summary>Rend des places (une vérification traitée, ou une réservation qu'on n'a pas utilisée).</summary>
    public void Release(int count = 1)
    {
        // Jamais sous zéro : un message rejoué ne rend pas deux fois la même place.
        while (true)
        {
            var current = Volatile.Read(ref _pending);
            if (Interlocked.CompareExchange(ref _pending, Math.Max(0, current - count), current) == current)
                return;
        }
    }
}

public static class RefreshPlaylistSourceHandler
{
    // Pas de transaction Wolverine : l'appel à Deezer et la pause qui suit ne doivent pas retenir une connexion ; les écritures du store partent tout de suite.
    [NonTransactional]
    public static async Task Handle(
        RefreshPlaylistSource command, IPlaylistSource source, IPlaylistSourceStore store, PlaylistsRules rules, PlaylistRefreshBacklog backlog,
        TimeProvider time, ILogger<RefreshPlaylistSource> logger, CancellationToken ct)
    {
        try
        {
            var known = (await store.FindAsync([command.PlaylistId], ct)).GetValueOrDefault(command.PlaylistId);
            switch (await source.CheckAsync(command.PlaylistId, ct))
            {
                case PlaylistCheck.Found found:
                    var changed = known is null || known.Gone || known.AnnouncedTracks != found.AnnouncedTracks;
                    await store.RecordCheckAsync(command.PlaylistId, found.AnnouncedTracks, time.GetUtcNow(), ct);
                    // La playlist a changé depuis ce que le cache en sait : sa prochaine lecture (le ▶) la relit chez Deezer.
                    if (changed)
                        await source.ForgetAsync(command.PlaylistId, rules.MaxPlaylistTracksRead, ct);
                    PlaylistsLog.SourceChecked(logger, changed);
                    break;
                case PlaylistCheck.NotFound:
                    await store.RecordCheckAsync(command.PlaylistId, null, time.GetUtcNow(), ct);
                    await source.ForgetAsync(command.PlaylistId, rules.MaxPlaylistTracksRead, ct);
                    PlaylistsLog.SourceGone(logger);
                    break;
                default:
                    // Deezer n'a pas répondu : rien ne s'en conclut, l'état ne change pas (piège 16) ; la réservation expire et une prochaine ouverture reprend.
                    PlaylistsLog.SourceUnavailable(logger);
                    break;
            }
        }
        finally
        {
            backlog.Release();
        }

        // La pause entre deux vérifications : la file est séquentielle, la suivante part après elle.
        await Task.Delay(rules.RefreshSpacing, time, ct);
    }
}
