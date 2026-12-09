using InSeconds.Api.Modules.Catalogue.Contracts;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>Un faux Deezer pour les playlists : rend la lecture qu'on lui donne et compte les lectures (le quota de Deezer est partagé).</summary>
internal sealed class ScriptedPlaylistSource : IPlaylistSource
{
    private int _reads;

    public PlaylistReading Reading { get; set; } = new PlaylistReading.NotFound();

    public int Reads => Volatile.Read(ref _reads);

    /// <summary>Une playlist de <paramref name="count"/> morceaux jouables, numérotés de 1 à <paramref name="count"/>.</summary>
    public static PlaylistReading Found(string title, int count, string? coverUrl = null) =>
        new PlaylistReading.Found(new PlaylistContent(
            9876543210, title, count,
            [.. Enumerable.Range(1, count).Select(i => new PlaylistTrack(i, $"Artiste {i}", $"Titre {i}", $"Titre {i}", $"https://cdn.example/c{i}.jpg"))], coverUrl));

    public Task<PlaylistReading> ReadAsync(string input, int maxTracks, CancellationToken ct)
    {
        Interlocked.Increment(ref _reads);
        return Task.FromResult(Reading);
    }

    /// <summary>Les morceaux dont Deezer n'a pas d'extrait : leur adresse manque du résultat.</summary>
    public HashSet<long> WithoutPreview { get; } = [];

    /// <summary>Les morceaux sur lesquels Deezer ne répond pas.</summary>
    public HashSet<long> UnavailablePreview { get; } = [];

    public Task<PlaylistPreviews> GetPreviewUrlsAsync(IReadOnlyCollection<long> deezerTrackIds, CancellationToken ct) =>
        Task.FromResult(new PlaylistPreviews(
            deezerTrackIds.Where(id => !WithoutPreview.Contains(id) && !UnavailablePreview.Contains(id)).ToDictionary(id => id, id => $"https://cdn.example/p{id}.mp3"),
            deezerTrackIds.Where(UnavailablePreview.Contains).ToHashSet()));
}
