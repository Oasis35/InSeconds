using InSeconds.Api.Modules.Catalogue.Contracts;

namespace InSeconds.Api.Modules.Playlists.Application;

/// <summary>
/// Ce qui explique les compteurs de la fiche d'une playlist, pour que le compte tombe juste : annoncés = jouables + muets + <paramref name="Duplicates"/> + <paramref name="Missing"/> +
/// <paramref name="OverLimit"/>.
/// </summary>
/// <param name="Replaced">Les titres **parmi les jouables** qui sont la version jouable d'un titre sans extrait, sur toute la playlist (pas seulement le dernier tirage) ; une version déjà dans la liste compte en doublon, pas ici.</param>
/// <param name="Duplicates">Les titres comptés une seule fois : leur version jouable est déjà dans la liste, ou sert à un autre titre.</param>
/// <param name="Missing">Les titres que Deezer compte dans la taille de la playlist sans les donner (ou sans rien d'exploitable) dans sa liste ; toujours 0 hors de Deezer.</param>
/// <param name="OverLimit">Les titres au-delà de ce qu'on lit d'une playlist (<c>Playlists:MaxPlaylistTracksRead</c>).</param>
public sealed record PlaylistComposition(int Replaced, int Duplicates, int Missing, int OverLimit)
{
    /// <param name="content">La liste en cache ; <c>null</c> pour une playlist faite à la main.</param>
    /// <param name="poolReplaced">Les muets du pool stocké qui ont une version jouable.</param>
    /// <param name="gap">Annoncés moins jouables moins muets, tels que la fiche les montre.</param>
    public static PlaylistComposition Of(PlaylistContent? content, int poolReplaced, int announced, int gap, int maxTracksRead)
    {
        var inserted = content?.Tracks.Count(t => t.Substitution is not null) ?? 0;
        var left = Math.Max(0, gap);
        if (content is null || content.Origin is not null)
            // Convertie ou à la main : chaque titre est connu, l'écart ne vient que des doublons.
            return new PlaylistComposition(content is null ? poolReplaced - Math.Min(left, poolReplaced) : inserted + poolReplaced, left, 0, 0);

        var replaced = (content.SilentOriginals?.Count ?? 0) - (content.Silent?.Count ?? 0);
        var overLimit = Math.Min(left, Math.Max(0, announced - maxTracksRead));
        var duplicates = Math.Clamp(replaced - inserted, 0, left - overLimit);
        return new PlaylistComposition(inserted, duplicates, left - overLimit - duplicates, overLimit);
    }
}
