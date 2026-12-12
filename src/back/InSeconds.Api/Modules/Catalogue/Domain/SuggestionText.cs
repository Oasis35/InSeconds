using System.Globalization;
using System.Text;

namespace InSeconds.Api.Modules.Catalogue.Domain;

/// <summary>
/// Normalisation des textes de l'index : minuscules, sans accents, tout ce qui n'est ni lettre ni chiffre devient une espace, espaces réduites à une.
/// La même fonction sert à ranger un morceau et à lire la saisie, pour qu'« Éric   Clapton » et « eric clapton » se retrouvent.
/// </summary>
public static class SuggestionText
{
    /// <summary>Mots de la saisie au plus pris en compte (le reste de la saisie est ignoré).</summary>
    public const int MaxTokens = 6;

    public static string Normalize(string text)
    {
        var decomposed = text.Normalize(NormalizationForm.FormD);
        var builder = new StringBuilder(decomposed.Length);
        var pendingSpace = false;
        foreach (var c in decomposed)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark)
                continue;
            if (char.IsLetterOrDigit(c))
            {
                if (pendingSpace && builder.Length > 0)
                    builder.Append(' ');
                pendingSpace = false;
                builder.Append(char.ToLowerInvariant(c));
            }
            else
            {
                pendingSpace = true;
            }
        }

        return builder.ToString();
    }

    /// <summary>Les mots de la saisie normalisée (au plus <see cref="MaxTokens"/>), vide si elle n'a ni lettre ni chiffre.</summary>
    public static string[] Tokens(string query) =>
        Normalize(query).Split(' ', StringSplitOptions.RemoveEmptyEntries).Take(MaxTokens).ToArray();
}
