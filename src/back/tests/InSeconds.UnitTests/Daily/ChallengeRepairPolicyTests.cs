using InSeconds.Api.Modules.Daily.Domain;

namespace InSeconds.UnitTests.Daily;

public class ChallengeRepairPolicyTests
{
    private static ChallengeUsage Usage(int started = 0, int pending = 0, params int[] touched) => new(started, pending, touched.ToHashSet());

    [Fact]
    public void Replace_AucunePartie_Permis() =>
        Assert.Equal(RepairRefusal.None, ChallengeRepairPolicy.CanReplace(3, Usage()));

    [Fact]
    public void Replace_ReponseOuVerrouSurCeMorceau_Refuse() =>
        Assert.Equal(RepairRefusal.TrackAlreadyPlayed, ChallengeRepairPolicy.CanReplace(2, Usage(started: 1, pending: 0, 1, 2)));

    [Fact]
    public void Replace_AutreMorceauTouche_PartiesTerminees_Permis() =>
        Assert.Equal(RepairRefusal.None, ChallengeRepairPolicy.CanReplace(4, Usage(started: 3, pending: 0, 1, 2)));

    [Fact]
    public void Replace_PartieEnCours_Refuse_MemeSurUnMorceauNonTouche() =>
        Assert.Equal(RepairRefusal.SessionsInProgress, ChallengeRepairPolicy.CanReplace(5, Usage(started: 1, pending: 1)));

    [Fact]
    public void Replace_MorceauJoueEtPartieEnCours_DitLeMorceauJoue() =>
        Assert.Equal(RepairRefusal.TrackAlreadyPlayed, ChallengeRepairPolicy.CanReplace(1, Usage(started: 2, pending: 1, 1)));

    [Fact]
    public void Regenerate_ZeroPartie_Permis() =>
        Assert.Equal(RepairRefusal.None, ChallengeRepairPolicy.CanRegenerate(Usage()));

    [Fact]
    public void Regenerate_UnePartieCommencee_QuelQueSoitSonStatut_Refuse() =>
        Assert.Equal(RepairRefusal.SessionsStarted, ChallengeRepairPolicy.CanRegenerate(Usage(started: 1)));

    [Fact]
    public void ReplaceTrack_GardeLesAutresPositions_EtPasseEnOrigineAdmin()
    {
        var challenge = DailyChallenge.Create(new DateOnly(2026, 10, 5), ChallengeOrigin.Nightly, [10, 20, 30]);

        challenge.ReplaceTrack(2, 99);

        Assert.Equal([10, 99, 30], challenge.Tracks.OrderBy(t => t.Position).Select(t => t.TrackId));
        Assert.Equal(ChallengeOrigin.Admin, challenge.Origin);
    }

    [Fact]
    public void ReplaceTrack_MorceauDejaDansLeDefi_Refuse()
    {
        var challenge = DailyChallenge.Create(new DateOnly(2026, 10, 5), ChallengeOrigin.Nightly, [10, 20, 30]);

        Assert.Throws<ArgumentException>(() => challenge.ReplaceTrack(2, 30));
    }

    private static readonly ChallengeRulesSnapshot Rules = new(70, 2, [1m, 3m, 5m, 10m]);

    [Fact]
    public void ReplaceAllTracks_RefigeLesReglesDuMomentEtLeDefiLesGardeSurUnSimpleRemplacement()
    {
        var challenge = DailyChallenge.Create(new DateOnly(2026, 10, 5), ChallengeOrigin.Nightly, [10, 20, 30], new ChallengeRulesSnapshot(50, 1, [2m]));

        challenge.ReplaceTrack(2, 99);
        Assert.Equal((50, 1), (challenge.Rules!.RetryScorePercent, challenge.Rules.HintsPerChallenge));

        challenge.ReplaceAllTracks([1, 2, 3], Rules);
        Assert.Equal((70, 2), (challenge.Rules!.RetryScorePercent, challenge.Rules.HintsPerChallenge));
        Assert.Throws<ArgumentNullException>(() => challenge.ReplaceAllTracks([1, 2, 3], null!));
    }

    [Fact]
    public void ReplaceAllTracks_SuitLeNombreDuTirage()
    {
        var challenge = DailyChallenge.Create(new DateOnly(2026, 10, 5), ChallengeOrigin.Nightly, [10, 20, 30]);

        challenge.ReplaceAllTracks([1, 2, 3, 4], Rules);
        Assert.Equal([1, 2, 3, 4], challenge.Tracks.OrderBy(t => t.Position).Select(t => t.TrackId));

        challenge.ReplaceAllTracks([7, 8], Rules);
        Assert.Equal([7, 8], challenge.Tracks.OrderBy(t => t.Position).Select(t => t.TrackId));
    }
}
