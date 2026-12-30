namespace InSeconds.Api.Modules.Catalogue.Contracts;

/// <summary>
/// Les playlists d'un autre service (Spotify, Apple Music) qu'il faut **convertir** avant de pouvoir les tirer (une recherche chez Deezer par morceau) : de quoi les annoncer tout de suite, par une seule lecture
/// de la page, et dire où en est la conversion qui court. La conversion elle-même reste <see cref="IPlaylistSource.ReadAsync"/>.
/// </summary>
public interface IPlaylistConversions
{
    /// <summary>Ce texte désigne-t-il une playlist à convertir ? Rien n'est lu.</summary>
    bool IsConvertible(string input);

    /// <summary>Les playlists de ce service peuvent être ajoutées (interrupteur relu à chaud).</summary>
    bool IsOpen(PlaylistService service);

    /// <summary>
    /// Ce qu'une **requête** répond à ce texte s'il désigne un service trop long à convertir sur place : <see cref="PlaylistReading.PreparationNeeded"/>, ou pourquoi son lien ne va
    /// pas ; <c>null</c> pour tous les autres. Rien n'est lu.
    /// </summary>
    PlaylistReading? RefusalInRequest(string input);

    /// <summary>Lit la page de la playlist collée, sans aucune recherche chez Deezer. Le texte collé n'est jamais journalisé (piège 36).</summary>
    Task<ConversionPreview> PreviewAsync(string input, CancellationToken ct);

    /// <summary>Où en est la conversion en cours de cette playlist (son lien canonique) ; <c>null</c> : aucune ne court dans ce processus.</summary>
    ConversionProgress? ProgressOf(string reference);
}

public abstract record ConversionPreview
{
    /// <summary>Ce n'est pas le lien d'une playlist à convertir (Deezer, texte libre).</summary>
    public sealed record NotConvertible : ConversionPreview;

    public sealed record NotFound : ConversionPreview;

    /// <summary>La page n'a pas pu être lue : rien ne s'en conclut (piège 16).</summary>
    public sealed record Unavailable(PlaylistService Service) : ConversionPreview;

    /// <summary>Ce service est fermé par son interrupteur : sa page n'a pas été lue.</summary>
    public sealed record Closed(PlaylistService Service) : ConversionPreview;

    /// <summary>Le lien d'une playlist que son propriétaire seul peut ouvrir.</summary>
    public sealed record PrivateLink(PlaylistService Service) : ConversionPreview;

    /// <param name="Reference">Le lien canonique de la playlist.</param>
    public sealed record Found(string Reference, string Title, string? CoverUrl, int TrackCount) : ConversionPreview;
}

/// <summary>Combien de morceaux ont été cherchés, sur combien.</summary>
public sealed record ConversionProgress(int Done, int Total);
