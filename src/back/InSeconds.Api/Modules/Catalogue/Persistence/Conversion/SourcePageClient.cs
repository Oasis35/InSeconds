using System.Net;
using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Deezer;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;

namespace InSeconds.Api.Modules.Catalogue.Persistence.Conversion;

/// <summary>
/// Lire la page publique d'une playlist chez un service à convertir : la demande, ses échecs (tous « pas de réponse », jamais « introuvable », sauf un 404 : piège 16), leur journal
/// et leur compte, et la mémoire (<see cref="DeezerOptions.EffectiveCache"/>) pour qu'un nouveau tirage ne relise pas la page. Chaque service n'apporte que l'adresse de sa page
/// et sa lecture.
/// </summary>
public abstract class SourcePageClient(HttpClient http, DeezerCache cache, IOptionsMonitor<DeezerOptions> options)
{
    /// <summary>Poids d'une playlist de 100 morceaux dans le cache (une recherche pèse 1, une liste de morceaux 20).</summary>
    private const int CacheSizePerHundredTracks = 20;

    /// <summary>Le début de la clé en mémoire.</summary>
    protected abstract string CachePrefix { get; }

    /// <summary>L'adresse de la page d'une playlist, relative au site du service.</summary>
    protected abstract Uri PageOf(string playlistId);

    /// <summary>Ce que dit la page ; <see cref="SourceLookup.Unavailable"/> si elle n'a plus la forme attendue.</summary>
    protected abstract SourceLookup Read(string playlistId, string html);

    /// <summary>Journalise une page illisible : le code HTTP seulement, jamais le lien (piège 36).</summary>
    protected abstract void LogUnreadable(int status);

    /// <summary>Journalise une page injoignable : la raison seulement, jamais le lien (piège 36).</summary>
    protected abstract void LogUnreachable(string reason);

    /// <summary>Compte une lecture ratée, par raison (<see cref="SourceReadFailure"/>).</summary>
    protected abstract void CountFailure(string reason);

    public async Task<SourceLookup> ReadAsync(string playlistId, CancellationToken ct) =>
        cache.Memory.TryGetValue(KeyOf(playlistId), out SourcePlaylist? cached) && cached is not null
            ? new SourceLookup.Found(cached)
            : await ReadFreshAsync(playlistId, ct);

    public async Task<SourceLookup> ReadFreshAsync(string playlistId, CancellationToken ct)
    {
        var lookup = await FetchAsync(playlistId, ct);
        if (lookup is SourceLookup.Found found)
        {
            var (sliding, max) = options.CurrentValue.EffectiveCache();
            var size = CacheSizePerHundredTracks * Math.Max(1, (found.Playlist.Tracks.Count + 99) / 100);
            cache.Memory.Set(KeyOf(playlistId), found.Playlist, new MemoryCacheEntryOptions { SlidingExpiration = sliding, AbsoluteExpirationRelativeToNow = max, Size = size });
        }

        return lookup;
    }

    private string KeyOf(string playlistId) => $"{CachePrefix}:playlist:{playlistId}";

    private async Task<SourceLookup> FetchAsync(string playlistId, CancellationToken ct)
    {
        try
        {
            using var response = await http.GetAsync(PageOf(playlistId), ct);
            if (response.StatusCode is HttpStatusCode.NotFound)
                return new SourceLookup.NotFound();
            if (!response.IsSuccessStatusCode)
            {
                LogUnreadable((int)response.StatusCode);
                return Failed(SourceReadFailure.Http);
            }

            var lookup = IsSameSite(response) ? Read(playlistId, await response.Content.ReadAsStringAsync(ct)) : new SourceLookup.Unavailable();
            if (lookup is not SourceLookup.Unavailable)
                return lookup;
            LogUnreadable((int)response.StatusCode);
            return Failed(SourceReadFailure.Unreadable);
        }
        catch (HttpRequestException)
        {
            // Jamais l'exception dans le journal : son message peut porter l'adresse, donc l'identifiant de la playlist collée (piège 36).
            LogUnreachable(SourceReadFailure.Network);
            return Failed(SourceReadFailure.Network);
        }
        catch (TaskCanceledException) when (!ct.IsCancellationRequested)
        {
            // Un délai du client HTTP est un échec du service, pas une annulation de l'appelant.
            LogUnreachable(SourceReadFailure.Timeout);
            return Failed(SourceReadFailure.Timeout);
        }
    }

    /// <summary>Une redirection qui sort du site du service ne dit rien de la playlist.</summary>
    private bool IsSameSite(HttpResponseMessage response) =>
        response.RequestMessage?.RequestUri is not { IsAbsoluteUri: true } final || string.Equals(final.Host, http.BaseAddress?.Host, StringComparison.OrdinalIgnoreCase);

    private SourceLookup.Unavailable Failed(string reason)
    {
        CountFailure(reason);
        return new SourceLookup.Unavailable();
    }
}
