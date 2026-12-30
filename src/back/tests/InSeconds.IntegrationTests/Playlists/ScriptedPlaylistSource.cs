using InSeconds.Api.Modules.Catalogue.Contracts;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>Un faux Deezer pour les playlists : rend la lecture qu'on lui donne et compte les lectures (le quota de Deezer est partagé).</summary>
internal sealed class ScriptedPlaylistSource : IPlaylistSource
{
    private int _reads;

    public PlaylistReading Reading { get; set; } = new PlaylistReading.NotFound();

    public int Reads => Volatile.Read(ref _reads);

    /// <summary>Une playlist de <paramref name="count"/> morceaux jouables, numérotés de 1 à <paramref name="count"/>.</summary>
    public static PlaylistReading Found(string title, int count, string? coverUrl = null, long playlistId = 9876543210) =>
        new PlaylistReading.Found(new PlaylistContent(
            playlistId, title, count,
            [.. Enumerable.Range(1, count).Select(i => new PlaylistTrack(i, $"Artiste {i}", $"Titre {i}", $"Titre {i}", $"https://cdn.example/c{i}.jpg"))], coverUrl));

    /// <summary>Une playlist de <paramref name="playable"/> morceaux jouables que Deezer annonce à <paramref name="announced"/> titres (la lecture en prend moins).</summary>
    public static PlaylistReading FoundAnnouncing(string title, int playable, int announced) =>
        new PlaylistReading.Found(new PlaylistContent(
            9876543210, title, announced,
            [.. Enumerable.Range(1, playable).Select(i => new PlaylistTrack(i, $"Artiste {i}", $"Titre {i}", $"Titre {i}", $"https://cdn.example/c{i}.jpg"))]));

    /// <summary>
    /// Une playlist Spotify convertie : <paramref name="found"/> morceaux retrouvés chez Deezer sur <paramref name="read"/> lus chez Spotify (100 : le plafond de
    /// l'embed). Son identifiant Deezer est le dérivé négatif que le vrai lecteur donne.
    /// </summary>
    public static PlaylistReading FoundFromSpotify(string title, int found, int read, string spotifyId = "37i9dQZF1DX8a1tdzq5tbM", IReadOnlyList<LostTrack>? lost = null) =>
        new PlaylistReading.Found(new PlaylistContent(
            -123456789, title, read,
            [.. Enumerable.Range(1, found).Select(i => new PlaylistTrack(i, $"Artiste {i}", $"Titre {i}", $"Titre {i}", $"https://cdn.example/c{i}.jpg"))],
            CoverUrl: null, Origin: new PlaylistOrigin($"https://open.spotify.com/playlist/{spotifyId}"), SourceTracks: read, LostTracks: lost ?? [.. Enumerable.Range(found + 1, read - found).Select(i => new LostTrack($"Perdu {i}", $"Chanson {i}"))]));

    /// <summary>Le dernier texte qu'on a demandé de lire (ce que le défi sait de sa source).</summary>
    public string? LastInput { get; private set; }

    /// <summary>Attendu avant de rendre une lecture : de quoi retenir une conversion en cours.</summary>
    public Func<CancellationToken, Task>? BeforeRead { get; set; }

    public async Task<PlaylistReading> ReadAsync(string input, int maxTracks, CancellationToken ct)
    {
        if (BeforeRead is not null)
            await BeforeRead(ct);
        LastInput = input;
        Interlocked.Increment(ref _reads);
        CacheEmpty &= Reading is not PlaylistReading.Found;
        return Reading;
    }

    /// <summary>Parmi <see cref="Reads"/>, celles demandées par un travail en file, qui patiente plus longtemps.</summary>
    public int QueuedReads => Volatile.Read(ref _queuedReads);

    private int _queuedReads;

    public Task<PlaylistReading> ReadQueuedAsync(string input, int maxTracks, CancellationToken ct)
    {
        Interlocked.Increment(ref _queuedReads);
        return ReadAsync(input, maxTracks, ct);
    }

    /// <summary>Les lectures « sans attendre Deezer » (le nouveau tirage) : elles rendent la même lecture que <see cref="ReadAsync"/>, comptées à part.</summary>
    public int CachedReads => Volatile.Read(ref _cachedReads);

    private int _cachedReads;

    public Task<PlaylistReading> ReadCachedAsync(string input, int maxTracks, CancellationToken ct)
    {
        LastInput = input;
        Interlocked.Increment(ref _cachedReads);
        return Task.FromResult(Reading);
    }

    /// <summary>Vrai : rien en cache (redéploiement, première fois) ; une lecture ou une relecture réussie le remplit.</summary>
    public bool CacheEmpty { get; set; }

    /// <summary>Ce que le cache garde : la même lecture que <see cref="ReadAsync"/> si elle a abouti, jamais comptée (aucun service n'est appelé).</summary>
    public Task<PlaylistContent?> PeekAsync(long playlistId, string? originReference, int maxTracks, CancellationToken ct) =>
        Task.FromResult(CacheEmpty ? null : (Reading as PlaylistReading.Found)?.Playlist);

    /// <summary>Les relectures que la file a demandées, dans l'ordre : l'identifiant et si elle était forcée (la playlist a changé).</summary>
    public List<(long PlaylistId, bool Force)> Refreshed { get; } = [];

    /// <summary>Faux : Deezer n'a pas répondu à la relecture (la liste gardée est inchangée).</summary>
    public bool RefreshSucceeds { get; set; } = true;

    public Task<bool> RefreshAsync(long deezerPlaylistId, int maxTracks, bool force, CancellationToken ct)
    {
        lock (Refreshed)
            Refreshed.Add((deezerPlaylistId, force));
        CacheEmpty &= !RefreshSucceeds;
        return Task.FromResult(RefreshSucceeds);
    }

    /// <summary>Ce que la vérification d'une playlist rend (la taille annoncée 0 par défaut) et les identifiants vérifiés ou oubliés, dans l'ordre.</summary>
    public PlaylistCheck Check { get; set; } = new PlaylistCheck.Found(0);

    public List<long> Checked { get; } = [];

    /// <summary>L'origine passée à chaque vérification (<c>null</c> pour une playlist Deezer), dans l'ordre.</summary>
    public List<string?> CheckedOrigins { get; } = [];

    public List<long> Forgotten { get; } = [];

    public Task<PlaylistCheck> CheckAsync(long deezerPlaylistId, string? originReference, CancellationToken ct)
    {
        lock (Checked)
            Checked.Add(deezerPlaylistId);
        lock (CheckedOrigins)
            CheckedOrigins.Add(originReference);
        return Task.FromResult(Check);
    }

    public Task ForgetAsync(long deezerPlaylistId, int maxTracks, CancellationToken ct)
    {
        lock (Forgotten)
            Forgotten.Add(deezerPlaylistId);
        return Task.CompletedTask;
    }

    /// <summary>Ce que la recherche rend (une liste vide par défaut) et le dernier texte cherché.</summary>
    public PlaylistSearch Search { get; set; } = new PlaylistSearch.Found([]);

    public string? LastQuery { get; set; }

    public Task<PlaylistSearch> SearchTracksAsync(string query, int limit, CancellationToken ct)
    {
        LastQuery = query;
        return Task.FromResult(Search);
    }

    /// <summary>Ce que Deezer dit de chaque morceau demandé : jouable par défaut, sauf ceux de <see cref="TrackLookups"/>.</summary>
    public Dictionary<long, PlaylistTrackLookup> TrackLookups { get; } = [];

    public Task<PlaylistTrackLookup> GetTrackAsync(long deezerTrackId, CancellationToken ct) =>
        Task.FromResult(TrackLookups.TryGetValue(deezerTrackId, out var lookup)
            ? lookup
            : new PlaylistTrackLookup.Found(new PlaylistTrack(deezerTrackId, $"Trouvé {deezerTrackId}", $"Morceau {deezerTrackId}", $"Morceau {deezerTrackId}", null)));

    /// <summary>Les morceaux dont Deezer n'a pas d'extrait : leur adresse manque du résultat.</summary>
    public HashSet<long> WithoutPreview { get; } = [];

    /// <summary>Les morceaux sur lesquels Deezer ne répond pas.</summary>
    public HashSet<long> UnavailablePreview { get; } = [];

    public Task<PlaylistPreviews> GetPreviewUrlsAsync(IReadOnlyCollection<long> deezerTrackIds, CancellationToken ct) =>
        Task.FromResult(new PlaylistPreviews(
            deezerTrackIds.Where(id => !WithoutPreview.Contains(id) && !UnavailablePreview.Contains(id)).ToDictionary(id => id, id => $"https://cdn.example/p{id}.mp3"),
            deezerTrackIds.Where(UnavailablePreview.Contains).ToHashSet()));
}
