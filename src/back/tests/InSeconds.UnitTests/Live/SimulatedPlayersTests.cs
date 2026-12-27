using InSeconds.Api.Modules.Gameplay.Contracts;
using InSeconds.Api.Modules.Live.Domain;

namespace InSeconds.UnitTests.Live;

public class SimulatedPlayersTests
{
    private static SimulatedCrowd Crowd(int count, int percent, int seed = 1) =>
        new(() => new CrowdSettings(count, percent, DurationScale.AllowedSeconds, new DurationScoringPolicy(DurationScale.Scores, 0)), new Random(seed));

    private static IReadOnlyList<SimulatedPlayer> Draw(int count, int percent, int seed = 1, int trackSeconds = 60) =>
        Crowd(count, percent, seed).Play(TimeSpan.FromSeconds(trackSeconds), 1, null);

    /// <summary>Beaucoup de morceaux joués par les mêmes : de quoi mesurer ce qu'ils font en moyenne.</summary>
    private static List<SimulatedPlayer[]> ManyTracks(int count, int percent)
    {
        var crowd = Crowd(count, percent);
        return [.. Enumerable.Range(0, 3000).Select(_ => crowd.Play(TimeSpan.FromSeconds(60), 1, null).ToArray())];
    }

    [Theory]
    [InlineData(1)]
    [InlineData(SimulatedCrowd.MaxCount)]
    public void LeNombreDemande_AvecDesNomsDistincts_MarquesBot(int count)
    {
        var names = Draw(count, 50).Select(p => p.Pseudo).ToList();

        Assert.Equal(count, names.Distinct().Count());
        Assert.All(names, name => Assert.EndsWith(SimulatedCrowd.Suffix, name, StringComparison.Ordinal));
    }

    [Fact]
    public void LesNoms_SontLesMemesDUnMorceauALAutre_PuisChangentAvecLaPartie()
    {
        var crowd = Crowd(3, 50);
        var first = crowd.Names(1);
        Assert.Equal(first, crowd.Play(TimeSpan.FromSeconds(60), 1, null).Select(p => p.Pseudo));
        Assert.Equal(first, crowd.Names(1));

        crowd.Renew();

        Assert.NotEqual(first, crowd.Names(1));
    }

    [Fact]
    public void SansReglage_PersonneNeJoue()
    {
        var crowd = new SimulatedCrowd(() => null, new Random(1));

        Assert.Empty(crowd.Names(1));
        Assert.Empty(crowd.Play(TimeSpan.FromSeconds(60), 1, null));
    }

    [Theory]
    [InlineData(1, 3)]
    [InlineData(3, 1)]
    [InlineData(4, 0)]
    [InlineData(9, 0)]
    public void EnComplement_ChaqueVraiJoueurPrendLaPlaceDUnFaux(int players, int expected)
    {
        var crowd = new SimulatedCrowd(
            () => new CrowdSettings(4, 50, DurationScale.AllowedSeconds, new DurationScoringPolicy(DurationScale.Scores, 0), Fill: true), new Random(1));

        Assert.Equal(expected, crowd.Names(players).Count);
        Assert.Equal(expected, crowd.Play(TimeSpan.FromSeconds(60), players, null).Count);
    }

    [Theory]
    [InlineData(0.0)]
    [InlineData(1.0)]
    public void LaDifficulteDuMorceau_RemplaceLeNiveauRegle(double foundRate) =>
        Assert.All(Crowd(6, 50).Play(TimeSpan.FromSeconds(60), 1, foundRate), p => Assert.Equal((foundRate == 1, foundRate == 1), (p.ArtistCorrect, p.TitleCorrect)));

    [Fact]
    public void ILsTrouventLArtisteOuLeTitre_AussiSouventQueLesVraisJoueurs()
    {
        var crowd = Crowd(1, 0);
        var found = Enumerable.Range(0, 5000).Average(_ => crowd.Play(TimeSpan.FromSeconds(60), 1, 0.36)[0] is { ArtistCorrect: false, TitleCorrect: false } ? 0d : 1);

        Assert.InRange(found, 0.33, 0.39);
    }

    [Theory]
    [InlineData(0, false)]
    [InlineData(100, true)]
    public void LeNiveau_AuxExtremes_NeTrouveRienOuTout(int percent, bool found)
    {
        for (var seed = 0; seed < 50; seed++)
            Assert.All(Draw(6, percent, seed), p =>
                Assert.Equal((found, found, found ? DurationScale.Scores.Single(s => s.Seconds == p.ListenedSeconds).Score : 0), (p.ArtistCorrect, p.TitleCorrect, p.Score)));
    }

    [Fact]
    public void ChacunASonCaractere_LeFortTrouvePlusQueLeFaible()
    {
        var tracks = ManyTracks(3, 50);
        double Found(int place) => tracks.Average(t => t[place].ArtistCorrect ? 1 : 0);

        Assert.InRange(Found(0), 0.45, 0.55);
        Assert.InRange(Found(1), 0.70, 0.80);
        Assert.InRange(Found(2), 0.20, 0.30);
    }

    [Theory]
    [InlineData(2)]
    [InlineData(5)]
    public void LaMoyenne_ResteLeNiveauRegle(int count) =>
        Assert.InRange(ManyTracks(count, 50).SelectMany(t => t).Average(p => p.ArtistCorrect ? 1d : 0), 0.47, 0.53);

    [Fact]
    public void QuiTrouveTout_APeuEcoute_EtQuiNeTrouveRien_Longtemps()
    {
        var players = ManyTracks(1, 50).Select(t => t[0]).ToList();
        decimal Listened(bool found) => players.Where(p => p.ArtistCorrect == found && p.TitleCorrect == found).Average(p => p.ListenedSeconds);

        Assert.True(Listened(true) * 2 < Listened(false));
    }

    [Fact]
    public void LeTempsNeFileQuePourQuiNeTrouveRien_EtPasAChaqueFois()
    {
        var players = ManyTracks(6, 30).SelectMany(t => t).ToList();
        var silent = players.Where(p => !p.Answered).ToList();

        Assert.NotEmpty(silent);
        Assert.All(silent, p => Assert.Equal((false, false, 0, TimeSpan.FromSeconds(60)), (p.ArtistCorrect, p.TitleCorrect, p.Score, p.AnswerTime)));
        Assert.True(silent.Count < players.Count(p => !p.ArtistCorrect && !p.TitleCorrect) / 4);
    }

    [Fact]
    public void LesReactions_SontParfoisEnvoyees_EtSuiventLeResultat()
    {
        var players = ManyTracks(6, 50).SelectMany(t => t).Where(p => p.Reaction is not null).ToList();

        Assert.NotEmpty(players);
        Assert.All(players, p => Assert.Contains(p.Reaction, LiveReactions.All));
        Assert.All(players, p => Assert.Equal(p.Reaction == LiveReactions.Hard, !p.ArtistCorrect && !p.TitleCorrect));
    }

    [Fact]
    public void LaReponse_VientApresLEcoute_EtAvantLaFinDuTemps_MemeAuPlusCourt()
    {
        for (var seed = 0; seed < 50; seed++)
        {
            Assert.All(Draw(6, 50, seed, trackSeconds: 20).Where(p => p.Answered), p =>
            {
                Assert.Contains(p.ListenedSeconds, DurationScale.AllowedSeconds);
                Assert.InRange(p.AnswerTime.TotalSeconds, (double)p.ListenedSeconds, 18);
            });
        }
    }
}
