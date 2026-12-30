using InSeconds.Api.Infrastructure.Settings;

namespace InSeconds.Api.Modules.Catalogue.Persistence.AppleMusic;

/// <summary>Réglages des playlists Apple Music, relus à chaud (<c>Catalogue:AppleMusic:*</c>) : une valeur invalide retombe sur le défaut.</summary>
public sealed class AppleMusicOptions
{
    public const string Section = "Catalogue:AppleMusic";

    public const string DefaultAddress = "https://music.apple.com";

    /// <summary>Une page de 300 morceaux pèse plus d'un mégaoctet.</summary>
    public const int DefaultTimeoutSeconds = 15;

    /// <summary>
    /// Les playlists Apple Music peuvent être ajoutées. Fermé (le défaut) : aucune page n'est lue chez Apple, vérifications comprises ; celles déjà ajoutées se jouent, et donnent
    /// de nouveaux défis tant que leur liste est gardée.
    /// </summary>
    [HotSetting(Group = "playlists")]
    public bool Enabled { get; set; }

    /// <summary>L'adresse du site d'Apple Music (https seulement, sans chemin) ; autre chose : défaut.</summary>
    [NotHotSetting("adresse du site d'Apple Music : réglée en SQL, jamais à l'écran")]
    public string Address { get; set; } = DefaultAddress;

    /// <summary>Le délai d'une lecture, en secondes (de 1 à 60) ; autre chose : défaut.</summary>
    [NotHotSetting("délai technique d'une lecture de page, réglé en SQL")]
    public int TimeoutSeconds { get; set; } = DefaultTimeoutSeconds;

    public Uri EffectiveAddress() =>
        Uri.TryCreate(Address, UriKind.Absolute, out var uri) && uri.Scheme == Uri.UriSchemeHttps && uri.AbsolutePath == "/" && uri.Query.Length == 0 && uri.UserInfo.Length == 0
            ? uri
            : new Uri(DefaultAddress);

    public TimeSpan EffectiveTimeout() => TimeSpan.FromSeconds(TimeoutSeconds is >= 1 and <= 60 ? TimeoutSeconds : DefaultTimeoutSeconds);
}
