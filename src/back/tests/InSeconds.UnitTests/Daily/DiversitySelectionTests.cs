using InSeconds.Api.Modules.Daily.Application;
using InSeconds.Api.Modules.Daily.Domain;
using InSeconds.Api.Modules.Gameplay.Domain;

namespace InSeconds.UnitTests.Daily;

/// <summary>
/// La diversité du tirage (piège 60) : un seul morceau par artiste, par genre et par décennie ; si le pool ne le permet pas, le genre se lâche
/// d'abord, puis la décennie, l'artiste en dernier recours ; le tirage reste déterministe et ne tombe jamais.
/// </summary>
public class DiversitySelectionTests
{
    private static readonly IReadOnlySet<int> NoCooldown = new HashSet<int>();

    private readonly CooldownSeededSelector _selector = new(new FisherYatesShuffle());

    /// <summary>Un pool de <paramref name="count"/> morceaux : chaque règle prend ses valeurs sur un nombre donné de cases (0 : jamais de conflit).</summary>
    private static Dictionary<int, TrackTraits> Pool(int count, int artists = 0, int genres = 0, int decades = 0) =>
        Enumerable.Range(1, count).ToDictionary(
            id => id,
            id => new TrackTraits(
                id,
                new HashSet<string> { $"artiste-{(artists == 0 ? id : id % artists)}" },
                new HashSet<string> { $"genre-{(genres == 0 ? id : id % genres)}" },
                decades == 0 ? null : 1950 + (id % decades * 10)));

    private TrackSelection Draw(IReadOnlyDictionary<int, TrackTraits> traits, int seed = 20_000, IReadOnlyCollection<int>? anchored = null) =>
        _selector.SelectDiverse(traits.Keys, NoCooldown, 5, seed, traits, anchored ?? []);

    private static int Distinct(IReadOnlyDictionary<int, TrackTraits> traits, IEnumerable<int> ids, Func<TrackTraits, string?> key) =>
        ids.Select(id => key(traits[id])).Distinct().Count();

    [Fact]
    public void Piege60_PoolVarie_UnSeulMorceauParArtisteGenreEtDecennie_SurToutesLesGraines()
    {
        var traits = Pool(120, artists: 40, genres: 12, decades: 8);

        for (var seed = 20_000; seed < 20_200; seed++)
        {
            var selection = Draw(traits, seed);

            Assert.Equal(DiversityRelaxation.Strict, selection.Relaxation);
            Assert.Equal(5, selection.TrackIds.Count);
            Assert.Equal(5, Distinct(traits, selection.TrackIds, t => t.Artists.Single()));
            Assert.Equal(5, Distinct(traits, selection.TrackIds, t => t.Genres.Single()));
            Assert.Equal(5, Distinct(traits, selection.TrackIds, t => t.Decade?.ToString()));
        }
    }

    [Fact]
    public void MemeGraine_MemeTirage()
    {
        var traits = Pool(120, artists: 40, genres: 12, decades: 8);

        Assert.Equal(Draw(traits).TrackIds, Draw(traits).TrackIds);
    }

    [Fact]
    public void SansAucunConflit_C_EstExactementLAncienTirage()
    {
        var traits = Pool(50);
        var plain = _selector.Select(traits.Keys, NoCooldown, 5, seed: 20_000);

        var selection = Draw(traits);

        Assert.Equal(plain.TrackIds, selection.TrackIds);
        Assert.Equal(DiversityRelaxation.Strict, selection.Relaxation);
    }

    [Fact]
    public void SansDonneesSurLesMorceaux_C_EstExactementLAncienTirage()
    {
        var plain = _selector.Select(Enumerable.Range(1, 50), NoCooldown, 5, seed: 20_000);

        var selection = _selector.SelectDiverse(Enumerable.Range(1, 50), NoCooldown, 5, 20_000, new Dictionary<int, TrackTraits>(), []);

        Assert.Equal(plain.TrackIds, selection.TrackIds);
    }

    [Fact]
    public void PasAssezDeGenres_LeGenreSeLacheEnPremier_ArtisteEtDecennieTiennent()
    {
        var traits = Pool(60, artists: 30, genres: 3, decades: 7);

        var selection = Draw(traits);

        Assert.Equal(DiversityRelaxation.NoGenre, selection.Relaxation);
        Assert.Equal(5, Distinct(traits, selection.TrackIds, t => t.Artists.Single()));
        Assert.Equal(5, Distinct(traits, selection.TrackIds, t => t.Decade?.ToString()));
    }

    [Fact]
    public void PasAssezDeDecennies_ApresLeGenre_LaDecennieSeLache_ArtisteTient()
    {
        var traits = Pool(60, artists: 30, genres: 3, decades: 2);

        var selection = Draw(traits);

        Assert.Equal(DiversityRelaxation.NoGenreNoDecade, selection.Relaxation);
        Assert.Equal(5, Distinct(traits, selection.TrackIds, t => t.Artists.Single()));
    }

    [Fact]
    public void PasAssezDArtistes_EnDernierRecours_PlusAucuneRegle_LeDefiNeTombePas()
    {
        var traits = Pool(40, artists: 4, genres: 3, decades: 2);

        var selection = Draw(traits);

        Assert.Equal(DiversityRelaxation.NoRules, selection.Relaxation);
        Assert.Equal(5, selection.TrackIds.Distinct().Count());
        Assert.True(selection.IsSufficient);
    }

    [Fact]
    public void LesMorceauxDejaRetenus_CompteurPourLesRegles()
    {
        var traits = Pool(60, artists: 30, genres: 12, decades: 8);
        var anchored = new[] { 3, 4 };

        var selection = _selector.SelectDiverse(traits.Keys, new HashSet<int>(anchored), 3, 20_000, traits, anchored);

        var all = anchored.Concat(selection.TrackIds).ToList();
        Assert.Equal(3, selection.TrackIds.Count);
        Assert.Equal(DiversityRelaxation.Strict, selection.Relaxation);
        Assert.Equal(5, Distinct(traits, all, t => t.Artists.Single()));
        Assert.Equal(5, Distinct(traits, all, t => t.Genres.Single()));
        Assert.Equal(5, Distinct(traits, all, t => t.Decade?.ToString()));
    }

    [Fact]
    public void LesMorceauxEnCooldown_NeSontJamaisTires()
    {
        var traits = Pool(60, artists: 30, genres: 12, decades: 8);
        var cooldown = traits.Keys.Where(id => id <= 50).ToHashSet();

        var selection = _selector.SelectDiverse(traits.Keys, cooldown, 5, 20_000, traits, []);

        Assert.All(selection.TrackIds, id => Assert.True(id > 50));
    }

    [Fact]
    public void PoolInsuffisant_RienNEstTire_Comme_Avant()
    {
        var traits = Pool(4, artists: 2);

        var selection = Draw(traits);

        Assert.Empty(selection.TrackIds);
        Assert.False(selection.IsSufficient);
        Assert.Equal(4, selection.EligibleCount);
    }

    [Fact]
    public void Imposes_JamaisRefuses_MaisLeResteLesEvite()
    {
        var traits = Pool(60, artists: 30, genres: 12, decades: 8);
        // 7 et 37 : même artiste (7 % 30 = 37 % 30) ; l'admin les impose tous les deux, ce n'est pas refusé.
        var selection = ForcedTrackSelection.Select(_selector, [.. traits.Keys], NoCooldown, [7, 37], 5, 20_000, traits);

        Assert.Contains(7, selection.TrackIds);
        Assert.Contains(37, selection.TrackIds);
        var drawn = selection.TrackIds.Where(id => id is not (7 or 37)).ToList();
        Assert.Equal(3, drawn.Count);
        Assert.DoesNotContain(drawn, id => traits[id].Artists.Overlaps(traits[7].Artists));
        Assert.Equal(5, selection.TrackIds.Distinct().Count());
    }

    [Fact]
    public void Imposes_LaRelaxationDuCompletementRemonte()
    {
        var traits = Pool(40, artists: 4, genres: 3, decades: 2);

        var selection = ForcedTrackSelection.Select(_selector, [.. traits.Keys], NoCooldown, [1], 5, 20_000, traits);

        Assert.Equal(DiversityRelaxation.NoRules, selection.Relaxation);
        Assert.Contains(1, selection.TrackIds);
    }

    [Theory]
    [InlineData("Daft Punk feat. Pharrell Williams", new[] { "daftpunk", "pharrellwilliams" })]
    [InlineData("Simon & Garfunkel", new[] { "simon", "garfunkel" })]
    [InlineData("Of Monsters and Men", new[] { "ofmonstersandmen" })]
    [InlineData("Florence + the Machine", new[] { "florencethemachine" })]
    [InlineData("AC/DC", new[] { "acdc" })]
    [InlineData("Calvin Harris ft. Rihanna", new[] { "calvinharris", "rihanna" })]
    [InlineData("Beyoncé", new[] { "beyonce" })]
    [InlineData("Måneskin, Iggy Pop", new[] { "maneskin", "iggypop" })]
    [InlineData("  ", new string[0])]
    public void ArtistKeys_CasseAccentsEtCollaborations(string artist, string[] expected) =>
        Assert.Equal(expected.OrderBy(k => k), TrackTraits.ArtistKeys(artist).OrderBy(k => k));

    [Fact]
    public void ArtistKeys_UnFeatNEstPasLeMemeArtisteQueSonInvite_MaisIlLeRencontre()
    {
        var a = TrackTraits.From(1, "Calvin Harris feat. Rihanna", ["Dance"], 2011);
        var b = TrackTraits.From(2, "Rihanna", ["Pop"], 2007);
        var taken = new DiversityTaken();
        taken.Add(a);

        Assert.False(taken.Accepts(b, DiversityRules.For(DiversityRelaxation.Strict)));
        Assert.True(taken.Accepts(b, DiversityRules.For(DiversityRelaxation.NoRules)));
    }

    [Fact]
    public void Decennie_SeLitSurLAnnee_UneAnneeInconnueNeCompte()
    {
        Assert.Equal(1990, TrackTraits.From(1, "A", [], 1994).Decade);
        Assert.Null(TrackTraits.From(1, "A", [], null).Decade);

        var taken = new DiversityTaken();
        taken.Add(TrackTraits.From(1, "A", ["x"], null));
        Assert.True(taken.Accepts(TrackTraits.From(2, "B", ["y"], null), DiversityRules.For(DiversityRelaxation.Strict)));
    }

    [Fact]
    public void CompteRenduDeLaTache_PorteLaRelaxation_QueLePanneauSystemLit()
    {
        var day = new DateOnly(2026, 12, 22);

        var strict = new GenerateChallengeResult(GenerationOutcome.Created, day, 1, 5, 200, 5).ToReport();
        var relaxed = new GenerateChallengeResult(GenerationOutcome.Created, day, 1, 5, 200, 5, (int)DiversityRelaxation.NoGenre).ToReport();

        Assert.Equal(0, strict["relaxation"]);
        Assert.Equal(1, relaxed["relaxation"]);
    }
}
