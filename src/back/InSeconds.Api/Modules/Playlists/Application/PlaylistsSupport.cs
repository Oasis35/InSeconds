using Microsoft.Extensions.Options;

namespace InSeconds.Api.Modules.Playlists.Application;

/// <summary>
/// Réglages du mode playlists, relus à chaud depuis <c>infra.settings</c> (<c>Playlists:…</c>), sans ligne nécessaire en base. Une limite abaissée ne
/// supprime aucun défi : elle ne joue que sur les prochaines créations.
/// </summary>
public sealed class PlaylistsOptions
{
    public const string Section = "Playlists";

    public const int DefaultTracksPerChallenge = 5;
    public const int DefaultMaxChallengesPerPlayer = 5;
    public const int DefaultPurgeAfterDays = 90;
    public const int DefaultMaxPlaylistTracksRead = 200;

    /// <summary>Morceaux tirés par défi (de 1 à 10) ; une playlist doit en offrir au moins autant de jouables.</summary>
    public int TracksPerChallenge { get; set; } = DefaultTracksPerChallenge;

    /// <summary>Défis qu'un compte peut avoir à la fois (de 1 à 50).</summary>
    public int MaxChallengesPerPlayer { get; set; } = DefaultMaxChallengesPerPlayer;

    /// <summary>Jours sans partie après lesquels un défi est supprimé (de 7 à 365).</summary>
    public int PurgeAfterDays { get; set; } = DefaultPurgeAfterDays;

    /// <summary>Morceaux lus chez Deezer dans une playlist, dans son ordre (de 10 à 500).</summary>
    public int MaxPlaylistTracksRead { get; set; } = DefaultMaxPlaylistTracksRead;
}

/// <summary>
/// Les limites en vigueur, lues à chaque appel. Une valeur hors bornes (écrite à la main en base) retombe sur le défaut, sans empêcher le jeu.
/// </summary>
public sealed class PlaylistsRules(IOptionsMonitor<PlaylistsOptions> options)
{
    public int TracksPerChallenge => InRange(options.CurrentValue.TracksPerChallenge, 1, 10, PlaylistsOptions.DefaultTracksPerChallenge);

    /// <summary>Le minimum de morceaux jouables d'une playlist : le nombre de morceaux d'un défi.</summary>
    public int MinPlayableTracks => TracksPerChallenge;

    public int MaxChallengesPerPlayer => InRange(options.CurrentValue.MaxChallengesPerPlayer, 1, 50, PlaylistsOptions.DefaultMaxChallengesPerPlayer);

    public int PurgeAfterDays => InRange(options.CurrentValue.PurgeAfterDays, 7, 365, PlaylistsOptions.DefaultPurgeAfterDays);

    public int MaxPlaylistTracksRead => InRange(options.CurrentValue.MaxPlaylistTracksRead, 10, 500, PlaylistsOptions.DefaultMaxPlaylistTracksRead);

    private static int InRange(int value, int min, int max, int fallback) => value >= min && value <= max ? value : fallback;
}

/// <summary>
/// La section « playlists » de la copie des données d'un joueur (RGPD) : les défis qu'il a créés. Une section vide (aucun défi) reste une section. Jamais
/// ce que les autres ont joué : le défi ne garde aucune partie.
/// </summary>
public sealed record PlaylistsDataExport(IReadOnlyList<PlaylistChallengeExport> Challenges);

/// <param name="Code">Le lien du défi.</param>
/// <param name="PlaylistTitle">Le titre de la playlist Deezer d'où il vient.</param>
/// <param name="Tracks">Les morceaux tirés (artiste et titre), dans l'ordre.</param>
public sealed record PlaylistChallengeExport(
    string Code, string PlaylistTitle, DateTimeOffset CreatedAt, DateTimeOffset? LastPlayedAt, IReadOnlyList<PlaylistTrackExport> Tracks);

public sealed record PlaylistTrackExport(int Position, string Artist, string Title);
