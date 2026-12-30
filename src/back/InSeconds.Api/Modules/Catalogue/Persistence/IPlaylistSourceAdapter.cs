using InSeconds.Api.Modules.Catalogue.Contracts;

namespace InSeconds.Api.Modules.Catalogue.Persistence;

/// <summary>
/// Un service dont on sait lire des playlists (Deezer, Spotify, demain YouTube Music ou Tidal) : <see cref="PlaylistSourceRouter"/> en tient le registre et choisit
/// l'adaptateur d'un texte collé ou d'une origine gardée. Ajouter un service à convertir = un <see cref="Conversion.IConvertedService"/> et son enregistrement : lecture, vérification et compteurs suivent. Seuls l'artiste
/// et le titre sortent d'un autre service ; les extraits, les pochettes et la recherche d'un morceau restent ceux de Deezer (piège 47), appariés par <see cref="DeezerMatching"/>.
/// </summary>
public interface IPlaylistSourceAdapter
{
    /// <summary>Le dernier recours du registre : prend tout texte qu'aucun autre adaptateur ne reconnaît (Deezer).</summary>
    bool IsFallback { get; }

    /// <summary>Ce texte collé désigne-t-il ce service ? Alors il ne va jamais chez un autre (même sans identifiant valide).</summary>
    bool Handles(string input);

    /// <summary>Cette origine gardée par un défi (<see cref="PlaylistOrigin"/>, <c>null</c> pour une playlist du service de base) est-elle celle de ce service ?</summary>
    bool HandlesOrigin(string? originReference);

    Task<PlaylistReading> ReadInputAsync(string input, int maxTracks, CancellationToken ct);

    /// <summary>Comme <see cref="ReadInputAsync"/>, pour un travail en file (<see cref="IPlaylistSource.ReadQueuedAsync"/>) ; par défaut, une lecture ordinaire.</summary>
    Task<PlaylistReading> ReadInputQueuedAsync(string input, int maxTracks, CancellationToken ct) => ReadInputAsync(input, maxTracks, ct);

    /// <summary>Comme <see cref="ReadInputAsync"/> sans attendre le service quand un cache sait déjà quelque chose ; par défaut, une lecture ordinaire.</summary>
    Task<PlaylistReading> ReadInputCachedAsync(string input, int maxTracks, CancellationToken ct) => ReadInputAsync(input, maxTracks, ct);

    /// <summary>Ce que le cache garde de la playlist, sans appeler le service ni rien écrire ; <c>null</c> sans rien de gardé (<see cref="IPlaylistSource.PeekAsync"/>).</summary>
    Task<PlaylistContent?> PeekAsync(long playlistId, string? originReference, int maxTracks, CancellationToken ct);

    /// <summary>Ce que le service dit aujourd'hui de la playlist (taille et empreinte, ou disparue, ou pas de réponse), sans passer par un cache.</summary>
    Task<PlaylistCheck> CheckAsync(long playlistId, string? originReference, CancellationToken ct);
}
