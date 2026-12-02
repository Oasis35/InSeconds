namespace InSeconds.Api.Modules.Catalogue.Domain;

/// <summary>
/// Une playlist Deezer suivie : la tâche <c>catalogue-suggest-new</c> la lit à chaque passage et dépose dans le sas « À valider » ses morceaux neufs.
/// Le titre et la taille sont ceux que Deezer annonçait quand l'admin l'a suivie (affichage seulement).
/// </summary>
public sealed class FollowedPlaylist
{
    public const int MaxTitleLength = 200;

    /// <summary>Le plafond de playlists suivies : chaque passage lit chacune chez Deezer (quota partagé, piège 16).</summary>
    public const int MaxFollowed = 10;

    private FollowedPlaylist()
    {
    }

    public FollowedPlaylist(long deezerPlaylistId, string title, int trackCount, DateTimeOffset addedAt)
    {
        DeezerPlaylistId = deezerPlaylistId;
        Title = title.Length > MaxTitleLength ? title[..MaxTitleLength] : title;
        TrackCount = trackCount;
        AddedAt = addedAt;
    }

    public long DeezerPlaylistId { get; private set; }

    public string Title { get; private set; } = null!;

    public int TrackCount { get; private set; }

    public DateTimeOffset AddedAt { get; private set; }

    /// <summary>Le dernier passage qui a lu cette playlist avec succès.</summary>
    public DateTimeOffset? LastReadAt { get; private set; }

    /// <summary>Morceaux que ce passage en a déposés dans le sas.</summary>
    public int? LastAdded { get; private set; }
}
