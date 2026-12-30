using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Catalogue.Persistence.Conversion;
using Microsoft.Extensions.Options;

namespace InSeconds.Api.Modules.Catalogue.Persistence.AppleMusic;

/// <summary>
/// Apple Music, tel que la conversion le voit : ses liens (<see cref="AppleMusicPlaylistLink"/>) et sa page publique (<see cref="IAppleMusicPlaylists"/>), derrière son interrupteur
/// (<see cref="AppleMusicOptions.Enabled"/>). 300 morceaux se convertissent en plusieurs minutes : toujours en file.
/// </summary>
public sealed class AppleMusicService(IAppleMusicPlaylists playlists, IOptionsMonitor<AppleMusicOptions> options) : IConvertedService
{
    public PlaylistService Service => PlaylistService.AppleMusic;

    public bool IsOpen => options.CurrentValue.Enabled;

    public bool MustQueue => true;

    public bool Recognizes(string input) => AppleMusicPlaylistLink.LooksLikeAppleMusic(input);

    public string? TryGetId(string input) => AppleMusicPlaylistLink.TryGetId(input);

    public bool IsPrivateLink(string input) => AppleMusicPlaylistLink.IsLibraryLink(input);

    public string CanonicalLink(string id) => AppleMusicPlaylistLink.CanonicalLink(id);

    public long StableId(string id) => AppleMusicPlaylistLink.StableId(id);

    public Task<SourceLookup> ReadAsync(string id, CancellationToken ct) => WhenOpenAsync(() => playlists.ReadAsync(id, ct));

    public Task<SourceLookup> ReadFreshAsync(string id, CancellationToken ct) => WhenOpenAsync(() => playlists.ReadFreshAsync(id, ct));

    private Task<SourceLookup> WhenOpenAsync(Func<Task<SourceLookup>> read) => IsOpen ? read() : Task.FromResult<SourceLookup>(new SourceLookup.Closed());
}
