using System.Text.RegularExpressions;

namespace InSeconds.Infrastructure.Observability;

/// <summary>
/// Les chemins dont un segment est un secret de lien (le code d'invitation d'un groupe, le code d'une playlist) : ce segment est remplacé par
/// <c>{code}</c> avant d'entrer dans une trace ou un journal, sinon un code lu dans Grafana suffirait à rejoindre le groupe. L'API donne les préfixes
/// (ce projet ne connaît pas ses routes) ; le segment masqué est celui qui suit le préfixe.
/// </summary>
public sealed class SecretPaths(IEnumerable<string> prefixes)
{
    public const string Placeholder = "{code}";

    private readonly string[] _prefixes = [.. prefixes.Select(prefix => prefix.TrimEnd('/') + "/")];

    // Un motif par préfixe, pour masquer dans un texte libre (message d'erreur, pile) : le segment qui suit le préfixe, jusqu'au premier séparateur.
    private readonly Regex[] _textPatterns = [.. prefixes.Select(prefix => new Regex(
        // Le préfixe commence un chemin : début du texte, après une espace, un guillemet, une parenthèse ou « = », ou juste après l'hôte d'une adresse
        // (« https://inseconds.cc/p/ABCD »), jamais au milieu d'un autre chemin (« /app/p/x »).
        @"(?:(?<=^|[\s'""`(\[=])|(?<=://[^/\s]+))" + Regex.Escape(prefix.TrimEnd('/') + "/") + @"(?<segment>[^/\s'""`?#&)\]|,;:]+)",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant,
        TimeSpan.FromMilliseconds(100)))];

    /// <summary>Les sous-chemins qui ne sont pas des codes (« /ranking/new »), laissés tels quels.</summary>
    public IReadOnlySet<string> Keep { get; init; } = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

    /// <summary>Masque un chemin (« /ranking/join/K7P2QX ») ou une adresse complète (« https://api…/api/social/invitations/ABCD2345/join ») : l'origine est gardée.</summary>
    public string? Mask(string? path)
    {
        if (string.IsNullOrEmpty(path))
            return path;
        if (!path.StartsWith('/') && Uri.TryCreate(path, UriKind.Absolute, out var uri) && (uri.Scheme == Uri.UriSchemeHttps || uri.Scheme == Uri.UriSchemeHttp))
        {
            var absolutePath = uri.AbsolutePath;
            var maskedPath = MaskPath(absolutePath);
            return maskedPath == absolutePath ? path : uri.GetLeftPart(UriPartial.Authority) + maskedPath + uri.Query + uri.Fragment;
        }
        return MaskPath(path);
    }

    /// <summary>
    /// Masque les codes de lien dans un texte libre (le message d'une exception, une pile) : chaque occurrence d'un préfixe suivi d'un code devient
    /// <c>préfixe/{code}</c>. Le texte d'une erreur du navigateur peut citer une adresse entière (« Cannot match any routes. URL Segment: … »).
    /// </summary>
    public string? MaskText(string? text)
    {
        if (string.IsNullOrEmpty(text))
            return text;
        var result = text;
        for (var i = 0; i < _prefixes.Length; i++)
        {
            var prefixLength = _prefixes[i].Length;
            result = _textPatterns[i].Replace(result, match =>
                Keep.Contains(match.Groups["segment"].Value) ? match.Value : match.Value[..prefixLength] + Placeholder);
        }

        return result;
    }

    private string MaskPath(string path)
    {
        foreach (var prefix in _prefixes)
        {
            if (!path.StartsWith(prefix, StringComparison.OrdinalIgnoreCase) || path.Length == prefix.Length)
                continue;
            var rest = path[prefix.Length..];
            var end = rest.IndexOf('/');
            var segment = end < 0 ? rest : rest[..end];
            if (segment.Length == 0 || Keep.Contains(segment))
                continue;
            return prefix + Placeholder + (end < 0 ? "" : rest[end..]);
        }
        return path;
    }
}
