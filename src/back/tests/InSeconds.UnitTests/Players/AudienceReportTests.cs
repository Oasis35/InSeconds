using InSeconds.Api.Modules.Players.Domain;
using InSeconds.Api.Modules.Players.Contracts;

namespace InSeconds.UnitTests.Players;

public class AudienceReportTests
{
    private static readonly DateOnly Today = new(2026, 12, 22);
    private static readonly DateOnly Launch = new(2026, 9, 15);

    private static DateOnly Ago(int days) => Today.AddDays(-days);

    /// <summary>Les parties d'un joueur ; la plus ancienne est sa première, sauf s'il jouait déjà avant.</summary>
    private static IEnumerable<PlayedDay> Plays(Guid id, bool playedBefore, params int[] daysAgo) =>
        daysAgo.Select(d => new PlayedDay(id, Ago(d), !playedBefore && d == daysAgo.Max()));

    private static AudienceReport Build(int days, IEnumerable<PlayedDay> plays, IEnumerable<PlayerArrival>? arrivals = null, DateOnly? launch = null, int? keptDays = null, bool everyArrival = true) =>
        AudienceReport.Build(days, Today, new AudiencePlays(launch ?? Launch, keptDays, everyArrival, plays.ToList()), (arrivals ?? []).ToList());

    [Fact]
    public void Habitue_AuMoinsQuatreJoursSurSept_AujourdhuiExclu()
    {
        var plays = Plays(Guid.NewGuid(), true, 1, 3, 5, 7).Concat(Plays(Guid.NewGuid(), true, 1, 2, 3)).Concat(Plays(Guid.NewGuid(), true, 1, 2, 3, 8));

        Assert.Equal(1, Build(30, plays).Current.Regulars);
    }

    [Fact]
    public void JoueursParJour_MoyenneDesJoursDeLaPeriode_EtDeCelleDAvant()
    {
        var plays = Plays(Guid.NewGuid(), true, 1, 2, 3, 4, 5, 6, 7).Concat(Plays(Guid.NewGuid(), true, 7, 8, 14, 15));

        var report = Build(7, plays);

        Assert.Equal(1.1, report.Current.PlayersPerDay);
        Assert.Equal(0.3, report.Previous!.PlayersPerDay);
    }

    [Fact]
    public void ArriveesDUnMode_SeulementCellesDeQuiYAJoueLeJourMeme()
    {
        var (played, later, never) = (Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid());
        var plays = Plays(played, false, 10, 3).Concat(Plays(later, false, 9)).ToList();
        PlayerArrival[] arrivals = [.. new[] { played, later, never }.Select(id => new PlayerArrival(id, Ago(10), "share"))];

        var mode = Build(30, plays, arrivals, everyArrival: false);

        Assert.Equal(new StayedCount(1, 1), mode.Current.Stayed);
        Assert.Equal(1, Assert.Single(mode.Sources).New);
        Assert.Equal(3, Assert.Single(Build(30, plays, arrivals).Sources).New);
    }

    [Fact]
    public void PeriodeDAvant_SeulementSiLeJeuExistaitDejaASonDebut()
    {
        Assert.NotNull(Build(30, []).Previous);
        // 180 jours avant le 22/12, le jeu n'était pas sorti.
        Assert.Null(Build(90, []).Previous);
        Assert.NotNull(Build(7, [], launch: Ago(14)).Previous);
        Assert.Null(Build(7, [], launch: Ago(13)).Previous);
        // Déjà purgée, même en partie, elle ne se compare pas : il faut aussi les sept jours d'avant, ceux des nouveaux restés.
        Assert.NotNull(Build(30, [], keptDays: 67).Previous);
        Assert.Null(Build(30, [], keptDays: 66).Previous);
    }

    [Fact]
    public void Restes_CeuxDontLeSeptiemeJourTombeDansLaPeriode()
    {
        var stayed = Guid.NewGuid();
        var gone = Guid.NewGuid();
        var tooRecent = Guid.NewGuid();
        var before = Guid.NewGuid();
        PlayerArrival[] arrivals =
        [
            new(stayed, Ago(8), "share"), new(gone, Ago(14), "share"), new(tooRecent, Ago(7), "share"), new(before, Ago(15), "share"),
        ];
        var plays = Plays(stayed, false, 8, 1).Concat(Plays(gone, false, 14, 6)).Concat(Plays(before, false, 15, 8));

        var report = Build(7, plays, arrivals);

        // Même sur 7 jours, il y a quelqu'un à compter ; « gone » est revenu le huitième jour, pas le septième.
        Assert.Equal(new StayedCount(1, 2), report.Current.Stayed);
        Assert.Equal(new StayedCount(1, 1), report.Previous!.Stayed);
    }

    [Fact]
    public void Semaines_ChaqueJoueurUneFois_HabitueDAbord_CommeLeChiffreDuHaut()
    {
        var plays = Plays(Guid.NewGuid(), true, 1, 2, 3, 4)
            .Concat(Plays(Guid.NewGuid(), true, 1, 2))
            .Concat(Plays(Guid.NewGuid(), false, 1, 2, 3, 4, 5))
            .Concat(Plays(Guid.NewGuid(), false, 3));

        var report = Build(7, plays);
        var weeks = report.Weeks;

        Assert.Equal([Ago(28), Ago(21), Ago(14), Ago(7)], weeks.Select(w => w.Start));
        Assert.Equal(new AudienceWeek(Ago(7), 2, 1, 1), weeks[^1]);
        Assert.Equal(report.Current.Regulars, weeks[^1].Regulars);
        Assert.Equal(new AudienceWeek(Ago(14), 0, 0, 0), weeks[^2]);
    }

    [Theory]
    [InlineData(7, 4)]
    [InlineData(30, 4)]
    [InlineData(90, 12)]
    public void Semaines_NombreSelonLaPeriode(int days, int expected) => Assert.Equal(expected, Build(days, []).Weeks.Count);

    [Fact]
    public void Semaines_AucuneAvantLePremierDefi() => Assert.Equal([Ago(14), Ago(7)], Build(90, [], launch: Ago(10)).Weeks.Select(w => w.Start));

    [Fact]
    public void Sources_LesArrivesDeLaPeriodeSeulement()
    {
        var sources = Build(7, [], [new(Guid.NewGuid(), Ago(7), "ig"), new(Guid.NewGuid(), Ago(8), "ig"), new(Guid.NewGuid(), Ago(1), null)]).Sources;

        Assert.Equal([("instagram", 1), ("unknown", 1)], sources.Select(s => (s.Key, s.New)));
    }

    [Fact]
    public void Sources_AutresSitesPuisSansSource_ALaFin()
    {
        string?[] sources = [null, null, null, "exemple.fr", "exemple.fr", "share"];

        var rows = Build(7, [], sources.Select(s => new PlayerArrival(Guid.NewGuid(), Ago(2), s))).Sources;

        Assert.Equal(["share", "other", "unknown"], rows.Select(r => r.Key));
    }

    [Theory]
    [InlineData(7)]
    [InlineData(30)]
    [InlineData(90)]
    public void LectureDepuis_CouvreLaPeriodeDAvantEtSesArrivees(int days) =>
        Assert.True(AudienceReport.ReadFrom(days, Today) <= Ago(2 * days + 7) && AudienceReport.ReadFrom(days, Today) <= Ago(28));
}
