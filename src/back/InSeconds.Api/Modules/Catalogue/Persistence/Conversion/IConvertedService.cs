using InSeconds.Api.Modules.Catalogue.Contracts;

namespace InSeconds.Api.Modules.Catalogue.Persistence.Conversion;

/// <summary>Une playlist lue chez un autre service que Deezer : son titre, ses morceaux (artiste et titre seulement) et l'adresse de son image, jamais l'image.</summary>
/// <param name="Id">L'identifiant de la playlist chez ce service.</param>
public sealed record SourcePlaylist(string Id, string Title, IReadOnlyList<SourceTrack> Tracks, string? CoverUrl = null);

/// <summary>Le résultat de la lecture d'une playlist chez un autre service : trouvée, introuvable (ou privée), ou pas de réponse exploitable.</summary>
public closed record SourceLookup
{
    public sealed record Found(SourcePlaylist Playlist) : SourceLookup;

    /// <summary>Le service répond, mais il n'y a pas de playlist lisible publiquement à cette adresse.</summary>
    public sealed record NotFound : SourceLookup;

    /// <summary>Panne, délai, blocage, ou page qui n'a plus la forme attendue : l'état réel est inconnu, on peut réessayer (piège 16).</summary>
    public sealed record Unavailable : SourceLookup;
}

/// <summary>
/// Un service dont les playlists se **convertissent** en playlists Deezer (<see cref="PlaylistConverter"/>) : reconnaître ses liens et lire ses pages, rien d'autre. En ajouter
/// un = une implémentation et un enregistrement (<c>CatalogueModule</c>).
/// </summary>
public interface IConvertedService
{
    PlaylistService Service { get; }

    /// <summary>Ce texte désigne-t-il ce service (même sans playlist valide) ? Alors il ne va jamais chez un autre.</summary>
    bool Recognizes(string input);

    /// <summary>L'identifiant de la playlist, ou <c>null</c> si le texte n'est pas un lien de playlist de ce service. Le texte n'est jamais journalisé (piège 36).</summary>
    string? TryGetId(string input);

    /// <summary>Le lien canonique de la playlist, que <see cref="TryGetId"/> relit : ce que le défi garde.</summary>
    string CanonicalLink(string id);

    /// <summary>Un identifiant stable et toujours négatif (jamais celui d'une playlist Deezer), pour ranger l'historique d'un créateur.</summary>
    long StableId(string id);

    Task<SourceLookup> ReadAsync(string id, CancellationToken ct);

    /// <summary>Relit la page **sans passer par la mémoire** : une vérification dit l'état d'aujourd'hui.</summary>
    Task<SourceLookup> ReadFreshAsync(string id, CancellationToken ct);
}
