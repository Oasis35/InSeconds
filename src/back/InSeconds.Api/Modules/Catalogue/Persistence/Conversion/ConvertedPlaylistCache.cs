using System.Text.Json;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Deezer;
using Microsoft.Extensions.Options;

namespace InSeconds.Api.Modules.Catalogue.Persistence.Conversion;

/// <summary>
/// La liste d'une playlist d'un autre service (Spotify, Apple Music) **déjà convertie** en morceaux Deezer, gardée dans le second niveau existant du cache des playlists (<c>infra.deezer_cache</c>, mêmes durées que
/// les playlists Deezer : 14 h glissantes, 48 h au plus, puis servie périmée <see cref="DeezerOptions.EffectiveCacheStale"/> jours de plus). Ce que la conversion coûte (la page,
/// puis une recherche Deezer par morceau, de quelques dizaines de secondes à quelques minutes) n'est ainsi payé qu'une fois par changement de la playlist. Ne garde que des métadonnées déjà
/// publiques (identifiants Deezer, artiste, titre, adresse d'une pochette, adresse de l'image de la playlist) : jamais d'audio, d'image ni d'adresse d'extrait (pièges 14 et 47),
/// aucune donnée d'un joueur, aucun texte collé (piège 36). Une panne de la base est un « absent » : le cache ne fait jamais échouer une lecture.
/// </summary>
public sealed class ConvertedPlaylistCache(IOptionsMonitor<DeezerOptions> options, IPlaylistCacheStore? store = null)
{
    /// <summary>Le temps d'une conversion partielle : que la création du défi, juste après elle, la reprenne sans tout refaire.</summary>
    public static readonly TimeSpan PartialFor = TimeSpan.FromMinutes(10);

    private static string PartialKeyOf(PlaylistService service, string id, int limit) => KeyOf(service, id, limit) + ":partial";

    private static string KeyOf(PlaylistService service, string id, int limit) => $"{PrefixOf(service)}:converted:{id}:{limit}";

    /// <summary>Le début de la clé, gardé en base : en changer oublierait toutes les conversions de ce service.</summary>
    private static string PrefixOf(PlaylistService service) => service switch
    {
        PlaylistService.Spotify => "spotify",
        PlaylistService.AppleMusic => "apple",
        _ => throw new ArgumentOutOfRangeException(nameof(service), service, "Ce service ne se convertit pas."),
    };

    /// <summary>Ce qui est gardé : le résultat de la conversion et l'empreinte de la page dont il vient.</summary>
    public sealed record Entry(string Fingerprint, PlaylistContent Content);

    /// <summary>L'entrée valide, ou <c>null</c>.</summary>
    public async Task<Entry?> GetAsync(PlaylistService service, string id, int limit, CancellationToken ct)
    {
        if (store is null)
            return null;
        var (sliding, max) = options.CurrentValue.EffectiveCache();
        return Read(await store.GetAsync(KeyOf(service, id, limit), sliding, max, ct));
    }

    /// <summary>La dernière conversion **même périmée** (au plus <see cref="DeezerOptions.EffectiveCacheStale"/> après son plafond) : pour répondre au ▶ sans rien attendre.</summary>
    public async Task<Entry?> GetStaleAsync(PlaylistService service, string id, int limit, CancellationToken ct)
    {
        if (store is null)
            return null;
        var o = options.CurrentValue;
        var (_, max) = o.EffectiveCache();
        return Read(await store.GetStaleAsync(KeyOf(service, id, limit), max, o.EffectiveCacheStale, ct));
    }

    /// <summary>Garde la conversion, qui remplace la précédente sans la vider d'abord.</summary>
    public async Task SetAsync(PlaylistService service, string id, int limit, Entry entry, CancellationToken ct)
    {
        if (store is null)
            return;
        var o = options.CurrentValue;
        var (sliding, max) = o.EffectiveCache();
        await store.SetAsync(KeyOf(service, id, limit), JsonSerializer.Serialize(entry), sliding, max, o.EffectiveCacheStale, ct);
        await store.RemoveByPrefixAsync(PartialKeyOf(service, id, limit), ct);
    }

    /// <summary>La conversion partielle qui vient d'être faite (des recherches chez Deezer sans réponse), ou <c>null</c>.</summary>
    public async Task<Entry?> GetPartialAsync(PlaylistService service, string id, int limit, CancellationToken ct) =>
        store is null ? null : Read(await store.GetAsync(PartialKeyOf(service, id, limit), PartialFor, PartialFor, ct));

    /// <summary>Garde une conversion partielle à part, <see cref="PartialFor"/> au plus : elle ne remplace jamais une conversion complète (piège 16).</summary>
    public async Task SetPartialAsync(PlaylistService service, string id, int limit, Entry entry, CancellationToken ct)
    {
        if (store is not null)
            await store.SetAsync(PartialKeyOf(service, id, limit), JsonSerializer.Serialize(entry), PartialFor, PartialFor, ct);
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
