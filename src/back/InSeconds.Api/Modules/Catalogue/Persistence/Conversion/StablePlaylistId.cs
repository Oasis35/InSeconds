using System.Security.Cryptography;
using System.Text;

namespace InSeconds.Api.Modules.Catalogue.Persistence.Conversion;

/// <summary>
/// Un identifiant stable de type <c>long</c> (toujours négatif : jamais celui d'une playlist Deezer) tiré de l'identifiant d'une playlist chez son service, pour que l'historique
/// « déjà tiré » d'un créateur se range comme celui d'une playlist Deezer.
/// </summary>
public static class StablePlaylistId
{
    public static long Of(string text)
    {
        var hash = SHA256.HashData(Encoding.ASCII.GetBytes(text));
        var value = BitConverter.ToUInt64(hash, 0) >> 1;
        return -(long)value - 1;
    }
}
