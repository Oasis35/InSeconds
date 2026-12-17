namespace InSeconds.Deezer;

/// <summary>
/// Un contenu gardé en base par <see cref="IPlaylistCacheStore"/> : le JSON écrit, et son âge depuis l'écriture (le cache mémoire en déduit
/// ce qui lui reste à vivre).
/// </summary>
public sealed record StoredCacheEntry(string Json, TimeSpan Age);

/// <summary>
/// Le second niveau du cache des playlists : une table qui survit aux déploiements, derrière <see cref="DeezerCache"/>. Il ne garde que des
/// métadonnées (jamais d'audio, d'image ni d'adresse d'extrait, pièges 14 et 47), rien de personnel et jamais un texte tapé par un joueur
/// (piège 36). Une entrée expire <c>sliding</c> après sa dernière lecture, et <c>max</c> après son écriture au plus tard.
/// </summary>
public interface IPlaylistCacheStore
{
    /// <summary>L'entrée si elle est encore valide, <c>null</c> sinon. Une panne de la base est un « absent » : le cache ne doit jamais faire échouer la lecture.</summary>
    Task<StoredCacheEntry?> GetAsync(string key, TimeSpan sliding, TimeSpan max, CancellationToken ct = default);

    /// <summary>Écrit (ou remplace) l'entrée, puis supprime les entrées expirées : la table ne grossit pas, sans tâche de purge. Une panne de la base est ignorée.</summary>
    Task SetAsync(string key, string json, TimeSpan sliding, TimeSpan max, CancellationToken ct = default);

    /// <summary>
    /// Comme <see cref="SetAsync(string, string, TimeSpan, TimeSpan, CancellationToken)"/>, mais la ligne reste <paramref name="stale"/> de plus après son plafond
    /// <paramref name="max"/> : de quoi la servir **périmée** (<see cref="GetStaleAsync"/>) quand un mode ne doit pas attendre Deezer. <see cref="TimeSpan.Zero"/> : comme
    /// avant, tout ce qui a expiré est supprimé. Par défaut, ignore <paramref name="stale"/> (un magasin sans conservation).
    /// </summary>
    Task SetAsync(string key, string json, TimeSpan sliding, TimeSpan max, TimeSpan stale, CancellationToken ct = default) =>
        SetAsync(key, json, sliding, max, ct);

    /// <summary>
    /// L'entrée **même périmée** (au plus <paramref name="stale"/> après son plafond <paramref name="max"/>), ou <c>null</c>. Ne sert qu'à répondre tout de suite à un joueur pendant
    /// que la liste se rafraîchit à côté : jamais la lecture ordinaire, qui ne rend que du valide. Une panne de la base est un « absent ».
    /// </summary>
    Task<StoredCacheEntry?> GetStaleAsync(string key, TimeSpan max, TimeSpan stale, CancellationToken ct = default) =>
        Task.FromResult<StoredCacheEntry?>(null);

    /// <summary>Vide la table (remise à zéro de l'hôte de test).</summary>
    Task ClearAsync(CancellationToken ct = default);

    /// <summary>Retire les entrées dont la clé commence par <paramref name="keyPrefix"/> (une playlist qui a changé : sa prochaine lecture se fait chez Deezer). Une panne est ignorée.</summary>
    Task RemoveByPrefixAsync(string keyPrefix, CancellationToken ct = default);
}
