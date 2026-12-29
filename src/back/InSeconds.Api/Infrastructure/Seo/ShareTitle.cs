using System.Text.Encodings.Web;
using System.Text.Unicode;

namespace InSeconds.Api.Infrastructure.Seo;

/// <summary>
/// Le titre d'un lien partagé (invitation de groupe, défi sur playlist) dans l'aperçu des messageries : les deux balises que nginx pose dans la page
/// (<c>nginx/share-links.conf.template</c> du front). Le nom vient d'un joueur ou d'une playlist : il est toujours échappé.
/// </summary>
public static class ShareTitle
{
    /// <summary>Rien à dire : nginx garde le titre fixe de la page.</summary>
    public const string None = "";

    // Les accents restent lisibles ; les guillemets droits, chevrons et esperluettes sont échappés.
    private static readonly HtmlEncoder Html = HtmlEncoder.Create(UnicodeRanges.All);

    public static string Tags(string title)
    {
        var content = Html.Encode(title);
        return $"""<meta property="og:title" content="{content}"><meta name="twitter:title" content="{content}">""";
    }
}
