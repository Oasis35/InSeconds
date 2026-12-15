using InSeconds.Api.Modules.Gameplay.Contracts;

namespace InSeconds.UnitTests.Gameplay;

/// <summary>
/// La mécanique du morceau en cours (pièges 35, 51 et 55), testée sur une classe fille minimale : elle ne dépend d'aucun mode. Les parties du Daily et des
/// Playlists en héritent (<c>DailySessionTests</c>, <c>PlaySessionTests</c> les exercent par leur propre API).
/// </summary>
public class TrackLockedSessionTests
{
    private sealed class FakeSession : TrackLockedSession
    {
        public int Answered { get; set; }

        public int Hinted { get; set; }

        public override int AnsweredCount => Answered;

        protected override int AnswersWithHint => Hinted;

        public void Release() => ReleaseLock();
    }

    [Fact]
    public void TurnOf_LeMorceauEnCoursEstLePremierSansReponse()
    {
        var session = new FakeSession { Answered = 2 };

        Assert.Equal(3, session.NextPosition);
        Assert.Equal(TrackTurn.AlreadyAnswered, session.TurnOf(2, 5));
        Assert.Equal(TrackTurn.Current, session.TurnOf(3, 5));
        Assert.Equal(TrackTurn.NotYet, session.TurnOf(4, 5));
        Assert.Equal(TrackTurn.Unknown, session.TurnOf(6, 5));
        Assert.Equal(TrackTurn.Unknown, session.TurnOf(0, 5));
    }

    [Fact]
    public void Piege35_KeepRound_PoseLeVerrouEtLePlancherDEcoute_QueLaMancheReconstitue()
    {
        var session = new FakeSession { Answered = 1 };
        Assert.Equal(0m, session.RoundOfCurrentTrack().ListenedSeconds);

        session.KeepRound(TrackRound.Resume(2m));

        Assert.Equal((short)2, session.CurrentPosition);
        Assert.Equal(2m, session.RoundOfCurrentTrack().ListenedSeconds);
    }

    [Fact]
    public void Piege35_UnVerrouSurUnAutreMorceau_NeCompteNiPlancherNiTentativeNiIndice()
    {
        var session = new FakeSession { Answered = 0 };
        session.KeepRound(TrackRound.Resume(3m));
        session.RecordFailedAttempt(3m, artistFound: true, titleFound: false);
        session.TakeHint(2, hintsPerChallenge: 2);

        // Le morceau 1 est répondu : le verrou (resté sur la position 1) ne parle plus du morceau en cours (2).
        session.Answered = 1;

        Assert.Equal(0m, session.RoundOfCurrentTrack().ListenedSeconds);
        Assert.Equal(0, session.FailedAttemptsOfCurrentTrack);
        Assert.Equal(0, session.HintLevelOfCurrentTrack);
    }

    [Fact]
    public void Piege51_RecordFailedAttempt_GardeCeQuiEtaitJuste_EtLePalierAnnonceDevientLePlancher()
    {
        var session = new FakeSession();
        session.KeepRound(TrackRound.Resume(1m));

        session.RecordFailedAttempt(2m, artistFound: true, titleFound: false);

        Assert.Equal(1, session.FailedAttemptsOfCurrentTrack);
        Assert.True(session.CurrentArtistFound);
        Assert.False(session.CurrentTitleFound);
        Assert.Equal(2m, session.CurrentListenedSeconds);
    }

    [Fact]
    public void Piege51_RecordFailedAttempt_UnPalierPlusCourtNeFaitJamaisBaisserLePlancher()
    {
        var session = new FakeSession();
        session.KeepRound(TrackRound.Resume(5m));

        session.RecordFailedAttempt(1m, artistFound: false, titleFound: false);

        Assert.Equal(5m, session.CurrentListenedSeconds);
    }

    [Fact]
    public void Piege51_CanOfferRetry_RefuseUneSecondeTentativeDejaEntamee()
    {
        var session = new FakeSession();
        Assert.True(session.CanOfferRetry(retryEnabled: true, claimedSeconds: 1m, blankAnswer: false, foundBoth: false));

        session.RecordFailedAttempt(1m, artistFound: false, titleFound: false);

        Assert.False(session.CanOfferRetry(retryEnabled: true, claimedSeconds: 1m, blankAnswer: false, foundBoth: false));
    }

    [Fact]
    public void Piege55_TakeHint_FigeLeNiveau_GardeLEcouteDejaVue_EtUnSecondAppelNeChangeRien()
    {
        var session = new FakeSession();
        session.KeepRound(TrackRound.Resume(4m));

        session.TakeHint(2, hintsPerChallenge: 2);
        session.TakeHint(4, hintsPerChallenge: 2);

        Assert.Equal(2, session.HintLevelOfCurrentTrack);
        Assert.Equal(4m, session.CurrentListenedSeconds);
        Assert.Equal(1, session.HintsUsed);
    }

    [Fact]
    public void Piege55_TakeHint_LeStockDuDefiSeDeduitDesReponses_EtUnStockEpuiseRefuse()
    {
        var session = new FakeSession { Answered = 2, Hinted = 2 };

        Assert.False(session.CanTakeHint(hintsPerChallenge: 2));
        Assert.Throws<InvalidOperationException>(() => session.TakeHint(1, hintsPerChallenge: 2));
        Assert.True(session.CanTakeHint(hintsPerChallenge: 3));
    }

    [Fact]
    public void Piege55_TakeHint_UnNiveauHorsBornes_EstRefuse()
    {
        var session = new FakeSession();

        Assert.Throws<ArgumentOutOfRangeException>(() => session.TakeHint(0, hintsPerChallenge: 2));
        Assert.Throws<ArgumentOutOfRangeException>(() => session.TakeHint(TrackHints.LevelCount + 1, hintsPerChallenge: 2));
    }

    [Fact]
    public void ReleaseLock_RemetLesSixChampsDuMorceauEnCoursAZero()
    {
        var session = new FakeSession();
        session.RecordFailedAttempt(2m, artistFound: true, titleFound: true);
        session.TakeHint(1, hintsPerChallenge: 2);

        session.Release();

        Assert.Null(session.CurrentPosition);
        Assert.Null(session.CurrentListenedSeconds);
        Assert.Equal((short)0, session.CurrentFailedAttempts);
        Assert.Equal((short)0, session.CurrentHintLevel);
        Assert.False(session.CurrentArtistFound);
        Assert.False(session.CurrentTitleFound);
    }
}
