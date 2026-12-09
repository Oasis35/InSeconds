namespace InSeconds.Api.Infrastructure.Caching;

/// <summary>
/// Une entrée du second niveau du cache des playlists Deezer (<c>IPlaylistCacheStore</c>) : de quoi ne pas repartir à vide après un déploiement. Du
/// contenu de catalogue (titres, artistes, pochettes en hachage), jamais d'audio, d'image ni d'adresse d'extrait (pièges 14 et 47), rien de
/// personnel (aucun <c>player_id</c>) et jamais un texte tapé par un joueur (piège 36). Valide <c>sliding</c> après sa dernière lecture et <c>max</c>
/// après son écriture au plus tard (réglages <c>Deezer:CacheSlidingHours</c> et <c>CacheMaxHours</c>) ; purgée à chaque écriture.
/// </summary>
public sealed class DeezerCacheEntry
{
    /// <summary>Clé du cache (<c>deezer:playlist:123:tracks:100</c>).</summary>
    public string Key { get; set; } = "";

    /// <summary>Le contenu en JSON.</summary>
    public string Value { get; set; } = "";

    public DateTimeOffset WrittenAt { get; set; }

    /// <summary>Dernière lecture, mise à jour au plus une fois par heure (une lecture ne doit pas coûter une écriture).</summary>
    public DateTimeOffset LastReadAt { get; set; }
}
