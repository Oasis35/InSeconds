using InSeconds.Api.Modules.Daily.Application;
using InSeconds.Api.Modules.Gameplay.Contracts;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace InSeconds.UnitTests.Gameplay;

/// <summary>Le contenu des indices (piège 55) : un niveau révèle une chose, sauf le dernier qui les réunit ; jamais la longueur des mots.</summary>
public class TrackHintsTests
{
    private static readonly HintSubject Daft = new("Daft Punk", "Get Lucky", 1994);

    [Theory]
    [InlineData("Daft Punk", "D. P.")]
    [InlineData("  daft   punk ", "D. P.")]
    [InlineData("AC/DC", "A.")]
    [InlineData("Jean-Michel Jarre", "J. J.")]
    [InlineData("\"Weird Al\" Yankovic", "W. A. Y.")]
    [InlineData("2Pac", "2.")]
    [InlineData("   ", "")]
    public void Initials_PremiereLettreDeChaqueMot_SansLaLongueur(string name, string expected) =>
        Assert.Equal(expected, TrackHints.Initials(name));

    [Theory]
    [InlineData(1994, 1990)]
    [InlineData(1990, 1990)]
    [InlineData(1999, 1990)]
    [InlineData(2000, 2000)]
    public void DecadeOf_PremierMillesime(int year, int expected) => Assert.Equal(expected, TrackHints.DecadeOf(year));

    [Fact]
    public void Niveau1_LaDecennie()
    {
        var fact = Assert.Single(TrackHints.Reveal(1, Daft));

        Assert.Equal(new HintFact(HintKind.Decade, "1990"), fact);
    }

    [Fact]
    public void Niveau2_LesInitialesDeLArtiste_SansLaDecennie()
    {
        var fact = Assert.Single(TrackHints.Reveal(2, Daft));

        Assert.Equal(new HintFact(HintKind.ArtistInitials, "D. P."), fact);
    }

    [Fact]
    public void Niveau2_AvecUnPays_LePaysPuisLesInitiales()
    {
        var facts = TrackHints.Reveal(2, Daft with { Country = "FR" });

        Assert.Equal([new HintFact(HintKind.Country, "FR"), new HintFact(HintKind.ArtistInitials, "D. P.")], facts);
    }

    [Fact]
    public void LePaysNEstQuAvecLArtiste_NiveauxUnEtTroisNeLeDisentPas()
    {
        var french = Daft with { Country = "FR" };

        Assert.DoesNotContain(TrackHints.Reveal(1, french).Concat(TrackHints.Reveal(3, french)), f => f.Kind == HintKind.Country);
        Assert.Equal(
            [HintKind.Decade, HintKind.Country, HintKind.ArtistInitials, HintKind.TitleInitials],
            TrackHints.Reveal(4, french).Select(f => f.Kind));
        Assert.Equal("country", HintKind.Country.WireName());
    }

    [Fact]
    public void Niveau3_LesInitialesDuTitre_SansLArtiste()
    {
        var fact = Assert.Single(TrackHints.Reveal(3, Daft));

        Assert.Equal(new HintFact(HintKind.TitleInitials, "G. L."), fact);
    }

    [Fact]
    public void Niveau4_ReunitLesTrois_DansLOrdre()
    {
        var facts = TrackHints.Reveal(4, Daft);

        Assert.Equal(
            [new HintFact(HintKind.Decade, "1990"), new HintFact(HintKind.ArtistInitials, "D. P."), new HintFact(HintKind.TitleInitials, "G. L.")],
            facts);
    }

    [Fact]
    public void AnneeInconnue_Niveau1RetombeSurLesInitialesDeLArtiste()
    {
        var fact = Assert.Single(TrackHints.Reveal(1, Daft with { ReleaseYear = null }));

        Assert.Equal(HintKind.ArtistInitials, fact.Kind);
    }

    [Fact]
    public void AnneeInconnue_Niveau4_SansDecennie()
    {
        var facts = TrackHints.Reveal(4, Daft with { ReleaseYear = null });

        Assert.Equal([HintKind.ArtistInitials, HintKind.TitleInitials], facts.Select(f => f.Kind));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(5)]
    public void NiveauHorsBornes_Refuse(int level) => Assert.Throws<ArgumentOutOfRangeException>(() => TrackHints.Reveal(level, Daft));

    // --- le niveau que l'écoute ouvre, d'après les réglages ---

    [Theory]
    [InlineData(0, 0)]
    [InlineData(0.5, 0)]
    [InlineData(1, 1)]
    [InlineData(2, 1)]
    [InlineData(3, 2)]
    [InlineData(4, 2)]
    [InlineData(5, 3)]
    [InlineData(10, 4)]
    public void HintLevelAt_LePlusHautSeuilAtteint(double listened, int expected) =>
        Assert.Equal(expected, Rules().HintLevelAt((decimal)listened));

    [Fact]
    public void Reglages_ParDefaut_DeuxIndicesParDefi() => Assert.Equal(2, Rules().HintsPerChallenge);

    [Fact]
    public void Reglage_HorsBornes_RetombeSurLeDefaut() =>
        Assert.Equal(DailyOptions.DefaultHintsPerChallenge, Rules(new DailyOptions { HintsPerChallenge = 9 }).HintsPerChallenge);

    [Theory]
    [InlineData(new[] { 1, 3, 5, 10 }, true)]
    [InlineData(new[] { 2 }, true)]
    [InlineData(new[] { 3, 1 }, false)]
    [InlineData(new[] { 1, 1 }, false)]
    [InlineData(new[] { 0, 1 }, false)]
    [InlineData(new[] { 1, 2, 3, 4, 5 }, false)]
    public void SeuilsValides_PositifsCroissants_AuPlusQuatre(int[] seconds, bool valid) =>
        Assert.Equal(valid, DailyOptions.IsValidHintUnlockDurations(seconds.Select(s => (decimal)s).ToArray()));

    [Fact]
    public void ControleDuDemarrage_RefuseDesSeuilsIncoherents_EtUnPlafondHorsBornes()
    {
        var problems = DailyOptionsChecks.Problems(new DailyOptions { HintsPerChallenge = 6, HintUnlockDurationsSeconds = [5m, 3m] });

        Assert.Contains(problems, p => p.StartsWith("Daily:HintsPerChallenge", StringComparison.Ordinal));
        Assert.Contains(problems, p => p.StartsWith("Daily:HintUnlockDurationsSeconds", StringComparison.Ordinal));
        Assert.Empty(DailyOptionsChecks.Problems(new DailyOptions()));
    }

    private static DailyRules Rules(DailyOptions? options = null) =>
        new(new StaticOptions(options ?? new DailyOptions()), NullLogger<DailyRules>.Instance);

    private sealed class StaticOptions(DailyOptions value) : IOptionsMonitor<DailyOptions>
    {
        public DailyOptions CurrentValue => value;

        public DailyOptions Get(string? name) => value;

        public IDisposable? OnChange(Action<DailyOptions, string?> listener) => null;
    }
}
