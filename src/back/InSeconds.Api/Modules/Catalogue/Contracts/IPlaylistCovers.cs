namespace InSeconds.Api.Modules.Catalogue.Contracts;

/// <summary>L'image d'une playlist, lue le temps d'une réponse : jamais écrite ni gardée (piège 47).</summary>
public interface IPlaylistCovers
{
    /// <summary>
    /// Les octets de l'image ; <c>null</c> si l'adresse n'est pas celle d'un serveur d'images de Deezer (l'image d'une playlist Spotify ne passe jamais
    /// par le serveur), ou s'il ne la donne pas à temps.
    /// </summary>
    Task<byte[]?> ReadAsync(string? coverUrl, CancellationToken ct);
}
