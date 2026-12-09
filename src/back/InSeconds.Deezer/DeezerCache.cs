using Microsoft.Extensions.Caching.Memory;

namespace InSeconds.Deezer;

/// <summary>
/// Le cache mémoire de Deezer : une instance dédiée, bornée en nombre d'entrées (conteneur à mémoire
/// contrainte, piège 24), pas l'<see cref="IMemoryCache"/> partagé de l'application. Dès qu'une
/// <see cref="MemoryCacheOptions.SizeLimit"/> est posée, chaque entrée doit déclarer sa taille
/// (<c>Size</c>), sinon <c>Set</c> lève une exception à l'exécution : le décorateur pose <c>Size = 1</c>.
/// </summary>
public sealed class DeezerCache : IDisposable
{
    /// <summary>
    /// Nombre d'unités du cache : une recherche pèse 1, une liste de morceaux d'une playlist 20. Soit au plus quelques dizaines de Mo
    /// (une recherche ~6 Ko, une playlist de 500 morceaux ~150 Ko), pour un VPS de 3,7 Go.
    /// </summary>
    public const int SizeLimit = 5000;

    /// <summary>Durée de garde des recherches et des playlists : du contenu d'un catalogue, qui bouge peu ; jamais une adresse d'extrait (piège 14).</summary>
    public static readonly TimeSpan Ttl = TimeSpan.FromHours(24);

    private readonly MemoryCache _memory = new(new MemoryCacheOptions { SizeLimit = SizeLimit });

    public IMemoryCache Memory => _memory;

    /// <summary>Vide le cache (remise à zéro de l'hôte de test).</summary>
    public void Clear() => _memory.Clear();

    public void Dispose() => _memory.Dispose();
}
