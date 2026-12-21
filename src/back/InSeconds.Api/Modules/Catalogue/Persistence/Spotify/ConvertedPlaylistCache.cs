using System.Text.Json;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Deezer;
using Microsoft.Extensions.Options;

namespace InSeconds.Api.Modules.Catalogue.Persistence.Spotify;

/// <summary>
/// La liste d'une playlist Spotify **déjà convertie** en morceaux Deezer, gardée dans le second niveau existant du cache des playlists (<c>infra.deezer_cache</c>, mêmes durées que
/// les playlists Deezer : 14 h glissantes, 48 h au plus, puis servie périmée <see cref="DeezerOptions.EffectiveCacheStale"/> jours de plus). Ce que la conversion coûte (la page
/// Spotify, puis jusqu'à 100 recherches Deezer, une quinzaine de secondes) n'est ainsi payé qu'une fois par changement de la playlist. Ne garde que des métadonnées déjà
/// publiques (identifiants Deezer, artiste, titre, adresse d'une pochette, adresse de l'image de la playlist) : jamais d'audio, d'image ni d'adresse d'extrait (pièges 14 et 47),
/// aucune donnée d'un joueur, aucun texte collé (piège 36). Une panne de la base est un « absent » : le cache ne fait jamais échouer une lecture.
/// </summary>
public sealed class ConvertedPlaylistCache(IOptionsMonitor<DeezerOptions> options, IPlaylistCacheStore? store = null)
{
    private static string KeyOf(string spotifyId, int limit) => $"spotify:converted:{spotifyId}:{limit}";

    /// <summary>Ce qui est gardé : le résultat de la conversion et l'empreinte de la page Spotify dont il vient.</summary>
    public sealed record Entry(string Fingerprint, PlaylistContent Content);

    /// <summary>L'entrée valide, ou <c>null</c>.</summary>
    public async Task<Entry?> GetAsync(string spotifyId, int limit, CancellationToken ct)
    {
        if (store is null)
            return null;
        var (sliding, max) = options.CurrentValue.EffectiveCache();
        return Read(await store.GetAsync(KeyOf(spotifyId, limit), sliding, max, ct));
    }

    /// <summary>La dernière conversion **même périmée** (au plus <see cref="DeezerOptions.EffectiveCacheStale"/> après son plafond) : pour répondre au ▶ sans rien attendre.</summary>
    public async Task<Entry?> GetStaleAsync(string spotifyId, int limit, CancellationToken ct)
    {
        if (store is null)
            return null;
        var o = options.CurrentValue;
        var (_, max) = o.EffectiveCache();
        return Read(await store.GetStaleAsync(KeyOf(spotifyId, limit), max, o.EffectiveCacheStale, ct));
    }

    /// <summary>Garde la conversion, qui remplace la précédente sans la vider d'abord.</summary>
    public async Task SetAsync(string spotifyId, int limit, Entry entry, CancellationToken ct)
    {
        if (store is null)
            return;
        var o = options.CurrentValue;
        var (sliding, max) = o.EffectiveCache();
        await store.SetAsync(KeyOf(spotifyId, limit), JsonSerializer.Serialize(entry), sliding, max, o.EffectiveCacheStale, ct);
    }

    private static Entry? Read(StoredCacheEntry? stored)
    {
        if (stored is null)
            return null;
        try
        {
            return JsonSerializer.Deserialize<Entry>(stored.Json);
        }
        catch (JsonException)
        {
            // Une ligne illisible vaut « absent » : la conversion se refait.
            return null;
        }
    }
}
