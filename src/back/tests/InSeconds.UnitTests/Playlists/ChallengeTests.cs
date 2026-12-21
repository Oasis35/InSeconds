using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Gameplay.Contracts;
using InSeconds.Api.Modules.Gameplay.Domain;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.Api.Modules.Playlists.Domain;
using Microsoft.Extensions.Options;

namespace InSeconds.UnitTests.Playlists;

/// <summary>Un défi sur playlist : sa création, son lien, le tirage des morceaux et les limites lues dans les réglages.</summary>
public class ChallengeTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 9, 8, 0, 0, TimeSpan.Zero);

    private static PlaylistTrack Track(long id, string? cover = "https://cdn/c.jpg") => new(id, $"Artiste {id}", $"Titre {id} (Live)", $"Titre {id}", cover);

    private static List<PlaylistTrack> Playlist(int count) => [.. Enumerable.Range(1, count).Select(i => Track(i))];

    // --- le défi ---

    [Fact]
    public void Create_GardeLesMorceauxDansLOrdre_AvecLeurPosition()
    {
        var challenge = Challenge.Create("ABCD2345", Guid.NewGuid(), 42, "Ma playlist", null, 7, [Track(5), Track(3), Track(9)], Now);

        Assert.Equal([1, 2, 3], challenge.Tracks.Select(t => t.Position));
        Assert.Equal([5L, 3L, 9L], challenge.Tracks.Select(t => t.DeezerTrackId));
        Assert.Equal(("Artiste 5", "Titre 5 (Live)", "Titre 5"), (challenge.Tracks[0].Artist, challenge.Tracks[0].Title, challenge.Tracks[0].DisplayTitle));
        Assert.Equal((42L, 7, Now, null), (challenge.PlaylistId, challenge.Seed, challenge.CreatedAt, challenge.LastPlayedAt));
    }

    [Fact]
    public void Create_TronqueLeTitreDeLaPlaylist_EtLesTextesTropLongs()
    {
        var long300 = new string('x', 300);
        var tracks = new[] { Track(1) with { Artist = long300, Title = long300, DisplayTitle = long300, CoverUrl = "https://cdn/" + long300 } };

        var challenge = Challenge.Create("ABCD2345", Guid.NewGuid(), 1, "  " + new string('t', 150) + "  ", null, 1, tracks, Now);

        Assert.Equal(Challenge.PlaylistTitleLength, challenge.PlaylistTitle.Length);
        Assert.Equal(ChallengeTrack.TextLength, challenge.Tracks[0].Artist.Length);
        Assert.Equal(ChallengeTrack.TextLength, challenge.Tracks[0].Title.Length);
        // Une adresse de pochette trop longue n'est pas coupée (elle ne marcherait plus) : pas de pochette.
        Assert.Null(challenge.Tracks[0].CoverUrl);
    }

    [Fact]
    public void Create_CodeInvalideOuAucunMorceau_Refuse()
    {
        Assert.Throws<ArgumentException>(() => Challenge.Create("abcd", Guid.NewGuid(), 1, "t", null, 1, [Track(1)], Now));
        Assert.Throws<ArgumentException>(() => Challenge.Create("ABCD2345", Guid.NewGuid(), 1, "t", null, 1, [], Now));
    }

    [Fact]
    public void Create_GardeL_ImageDeLaPlaylist_SiElleTientDansLaColonne()
    {
        Assert.Equal("https://cdn-images.dzcdn.net/images/playlist/abc/250x250.jpg",
            Challenge.Create("ABCD2345", Guid.NewGuid(), 1, "t", "https://cdn-images.dzcdn.net/images/playlist/abc/250x250.jpg", 1, [Track(1)], Now).PlaylistCoverUrl);
        Assert.Null(Challenge.Create("ABCD2345", Guid.NewGuid(), 1, "t", "https://cdn-images.dzcdn.net/" + new string('x', 300), 1, [Track(1)], Now).PlaylistCoverUrl);
        Assert.Null(Challenge.Create("ABCD2345", Guid.NewGuid(), 1, "t", null, 1, [Track(1)], Now).PlaylistCoverUrl);
    }

    [Fact]
    public void MarkPlayed_GardeLaDateDeLaDernierePartie()
    {
        var challenge = Challenge.Create("ABCD2345", Guid.NewGuid(), 1, "t", null, 1, [Track(1)], Now);

        challenge.MarkPlayed(Now.AddDays(3));

        Assert.Equal(Now.AddDays(3), challenge.LastPlayedAt);
    }

    // --- le lien ---

    [Fact]
    public void Code_Genere_EstUnCodePossible()
    {
        for (var i = 0; i < 50; i++)
        {
            var code = ChallengeCode.Generate();
            Assert.Equal(code, ChallengeCode.Normalize(code));
            Assert.Equal(ChallengeCode.Length, code.Length);
        }
    }

    [Theory]
    [InlineData(" abcd2345 ", "ABCD2345")]
    [InlineData("ABCD2345", "ABCD2345")]
    [InlineData("ABCD234", null)]
    [InlineData("ABCD2340", null)] // le 0 n'est pas dans l'alphabet
    [InlineData("ABCD234I", null)] // ni le I
    [InlineData("", null)]
    [InlineData(null, null)]
    public void Code_Normalize(string? input, string? expected) => Assert.Equal(expected, ChallengeCode.Normalize(input));

    // --- le tirage ---

    [Fact]
    public void Draw_MemeGraine_MemesMorceaux_GraineDifferente_AutresMorceaux()
    {
        var playlist = Playlist(40);
        var shuffle = new FisherYatesShuffle();

        var first = ChallengeDraw.Pick(playlist, 5, 1234, shuffle);
        var again = ChallengeDraw.Pick(playlist, 5, 1234, shuffle);
        var other = ChallengeDraw.Pick(playlist, 5, 99, shuffle);

        Assert.Equal(first, again);
        Assert.NotEqual(first, other);
        Assert.Equal(5, first.Select(t => t.DeezerTrackId).Distinct().Count());
        Assert.All(first, t => Assert.Contains(t, playlist));
    }

    [Fact]
    public void Draw_PasAssezDeMorceaux_Refuse_EtCompteInvalide_Refuse()
    {
        Assert.Throws<ArgumentException>(() => ChallengeDraw.Pick(Playlist(4), 5, 1, new FisherYatesShuffle()));
        Assert.Throws<ArgumentOutOfRangeException>(() => ChallengeDraw.Pick(Playlist(4), 0, 1, new FisherYatesShuffle()));
    }

    [Fact]
    public void Draw_PrefereLesJamaisTires_PuisLesMoinsRecents()
    {
        var playlist = Playlist(8);
        var shuffle = new FisherYatesShuffle();
        // 1 à 3 tirés hier, 4 et 5 tirés avant-hier : 6, 7 et 8 n'ont jamais été tirés.
        var lastDrawn = new Dictionary<long, DateTimeOffset>
        {
            [1] = Now,
            [2] = Now,
            [3] = Now,
            [4] = Now.AddDays(-1),
            [5] = Now.AddDays(-1),
        };

        var picked = ChallengeDraw.Pick(playlist, 5, 7, shuffle, lastDrawn).Select(t => t.DeezerTrackId).ToList();

        Assert.Equal([6L, 7L, 8L], picked.Take(3).Order());
        Assert.Equal([4L, 5L], picked.Skip(3).Order());
    }

    [Fact]
    public void Draw_ToutEstVu_Reboucle_EtRendQuandMemeLeNombreDemande()
    {
        var playlist = Playlist(5);
        var lastDrawn = playlist.ToDictionary(t => t.DeezerTrackId, t => Now.AddHours(-t.DeezerTrackId));

        var picked = ChallengeDraw.Pick(playlist, 5, 3, new FisherYatesShuffle(), lastDrawn);

        Assert.Equal(5, picked.Select(t => t.DeezerTrackId).Distinct().Count());
        // Le moins récent d'abord : 5 (il y a 5 h), puis 4, 3, 2, 1.
        Assert.Equal([5L, 4L, 3L, 2L, 1L], picked.Select(t => t.DeezerTrackId));
    }

    [Fact]
    public void Draw_CountSeen_CompteLesVusEtLesTires()
    {
        var playlist = Playlist(10);
        var lastDrawn = new Dictionary<long, DateTimeOffset> { [1] = Now, [2] = Now, [99] = Now };

        // 99 n'est plus dans la playlist : il ne compte pas ; 2 est déjà vu et redéjà tiré : une seule fois.
        Assert.Equal(4, ChallengeDraw.CountSeen(playlist, lastDrawn, [Track(2), Track(3), Track(4)]));
        Assert.Equal(0, ChallengeDraw.CountSeen(playlist, new Dictionary<long, DateTimeOffset>(), []));
    }

    [Fact]
    public void Draw_UneGraineNeuve_EstPositive()
    {
        for (var i = 0; i < 20; i++)
            Assert.True(ChallengeDraw.NewSeed() >= 0);
    }

    // --- les réglages ---

    [Fact]
    public void Rules_Defauts()
    {
        var rules = new PlaylistsRules(new FixedOptions(new PlaylistsOptions()), new FixedRoundRules());

        Assert.Equal((5, 5, 100, 90, 1200, 15), (rules.TracksPerChallenge, rules.MinPlayableTracks, rules.MaxChallengesPerPlayer, rules.PurgeAfterDays, rules.MaxPlaylistTracksRead, rules.SmallPlaylistTracks));
    }

    [Fact]
    public void Rules_VerificationALOuverture_Defauts_Bornes_EtZeroRetombeSurLeDefaut()
    {
        var defaults = new PlaylistsRules(new FixedOptions(new PlaylistsOptions()), new FixedRoundRules());
        var tuned = new PlaylistsRules(new FixedOptions(new PlaylistsOptions { RefreshOnOpenAfterSeconds = 1800, RefreshOnOpenMax = 3, RefreshQueueMax = 50, RefreshSpacingMs = 300, WarmOnOpenMax = 1 }), new FixedRoundRules());
        var off = new PlaylistsRules(new FixedOptions(new PlaylistsOptions { RefreshOnOpenAfterSeconds = 0, WarmOnOpenMax = 0 }), new FixedRoundRules());
        var outOfBounds = new PlaylistsRules(new FixedOptions(new PlaylistsOptions { RefreshOnOpenAfterSeconds = 500000, RefreshOnOpenMax = 0, RefreshQueueMax = 1, RefreshSpacingMs = 5, WarmOnOpenMax = 99 }), new FixedRoundRules());

        Assert.Equal((TimeSpan.FromSeconds(45), 5, 200, TimeSpan.FromMilliseconds(150), 3), (defaults.RefreshAfter, defaults.RefreshOnOpenMax, defaults.RefreshQueueMax, defaults.RefreshSpacing, defaults.WarmOnOpenMax));
        Assert.Equal((TimeSpan.FromMinutes(30), 3, 50, TimeSpan.FromMilliseconds(300), 1), (tuned.RefreshAfter, tuned.RefreshOnOpenMax, tuned.RefreshQueueMax, tuned.RefreshSpacing, tuned.WarmOnOpenMax));
        Assert.Equal(TimeSpan.FromSeconds(45), off.RefreshAfter);
        Assert.Equal(0, off.WarmOnOpenMax);
        Assert.Equal((TimeSpan.FromSeconds(45), 5, 200, TimeSpan.FromMilliseconds(150), 3), (outOfBounds.RefreshAfter, outOfBounds.RefreshOnOpenMax, outOfBounds.RefreshQueueMax, outOfBounds.RefreshSpacing, outOfBounds.WarmOnOpenMax));
    }

    [Fact]
    public void Backlog_NeDonnePasPlusQueLePlafond_EtRendLesPlaces()
    {
        var backlog = new PlaylistRefreshBacklog();

        Assert.Equal(3, backlog.TryReserve(3, 4));
        Assert.Equal(1, backlog.TryReserve(3, 4));
        Assert.Equal(0, backlog.TryReserve(1, 4));
        backlog.Release(2);
        Assert.Equal(2, backlog.TryReserve(5, 4));
        Assert.Equal(4, backlog.Pending);
    }

    [Fact]
    public void Rules_ValeurHorsBornes_RetombeSurLeDefaut_ValeurValide_EstGardee()
    {
        var rules = new PlaylistsRules(new FixedOptions(new PlaylistsOptions
        {
            TracksPerChallenge = 0,
            MaxChallengesPerPlayer = 3,
            PurgeAfterDays = 1,
            MaxPlaylistTracksRead = 5000,
            SmallPlaylistTracks = 0,
        }), new FixedRoundRules());

        Assert.Equal((5, 3, 90, 1200), (rules.TracksPerChallenge, rules.MaxChallengesPerPlayer, rules.PurgeAfterDays, rules.MaxPlaylistTracksRead));
        // 0 est une valeur permise : plus jamais de ligne « petite playlist ».
        Assert.Equal(0, rules.SmallPlaylistTracks);
        Assert.Equal(15, new PlaylistsRules(new FixedOptions(new PlaylistsOptions { SmallPlaylistTracks = 101 }), new FixedRoundRules()).SmallPlaylistTracks);
    }

    private sealed class FixedOptions(PlaylistsOptions value) : IOptionsMonitor<PlaylistsOptions>
    {
        public PlaylistsOptions CurrentValue => value;

        public PlaylistsOptions Get(string? name) => value;

        public IDisposable? OnChange(Action<PlaylistsOptions, string?> listener) => null;
    }

    private sealed class FixedRoundRules : IRoundRules
    {
        public IReadOnlyList<decimal> AllowedDurations => DurationScale.AllowedSeconds;

        public IReadOnlyList<DurationScore> DurationScores => DurationScale.Scores;

        public IScoringPolicy Scoring => new DurationScoringPolicy(DurationScale.Scores, 50);

        public int RetryScorePercent => 50;

        public int HintsPerChallenge => 2;

        public IReadOnlyList<decimal> HintUnlockSeconds => [1m, 3m, 5m, 10m];
    }
}
