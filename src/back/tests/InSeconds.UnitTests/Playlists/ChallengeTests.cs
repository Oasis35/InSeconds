using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Gameplay.Domain;
using InSeconds.Api.Modules.Gameplay.Contracts;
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
        var challenge = Challenge.Create("ABCD2345", Guid.NewGuid(), 42, "Ma playlist", 7, [Track(5), Track(3), Track(9)], Now);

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

        var challenge = Challenge.Create("ABCD2345", Guid.NewGuid(), 1, "  " + new string('t', 150) + "  ", 1, tracks, Now);

        Assert.Equal(Challenge.PlaylistTitleLength, challenge.PlaylistTitle.Length);
        Assert.Equal(ChallengeTrack.TextLength, challenge.Tracks[0].Artist.Length);
        Assert.Equal(ChallengeTrack.TextLength, challenge.Tracks[0].Title.Length);
        // Une adresse de pochette trop longue n'est pas coupée (elle ne marcherait plus) : pas de pochette.
        Assert.Null(challenge.Tracks[0].CoverUrl);
    }

    [Fact]
    public void Create_CodeInvalideOuAucunMorceau_Refuse()
    {
        Assert.Throws<ArgumentException>(() => Challenge.Create("abcd", Guid.NewGuid(), 1, "t", 1, [Track(1)], Now));
        Assert.Throws<ArgumentException>(() => Challenge.Create("ABCD2345", Guid.NewGuid(), 1, "t", 1, [], Now));
    }

    [Fact]
    public void MarkPlayed_GardeLaDateDeLaDernierePartie()
    {
        var challenge = Challenge.Create("ABCD2345", Guid.NewGuid(), 1, "t", 1, [Track(1)], Now);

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

        Assert.Equal((5, 5, 5, 90, 200), (rules.TracksPerChallenge, rules.MinPlayableTracks, rules.MaxChallengesPerPlayer, rules.PurgeAfterDays, rules.MaxPlaylistTracksRead));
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
        }), new FixedRoundRules());

        Assert.Equal((5, 3, 90, 200), (rules.TracksPerChallenge, rules.MaxChallengesPerPlayer, rules.PurgeAfterDays, rules.MaxPlaylistTracksRead));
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
