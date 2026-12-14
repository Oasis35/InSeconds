using InSeconds.Api.Modules.Gameplay.Contracts;
using InSeconds.Api.Modules.Playlists.Domain;

namespace InSeconds.UnitTests.Playlists;

/// <summary>La partie d'un défi sur playlist : ce que « Abandonner » garde, lève et refuse.</summary>
public class PlaySessionTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 14, 12, 0, 0, TimeSpan.Zero);

    [Fact]
    public void Abandon_GardeLesReponsesEtLeScore_LeveLeVerrou_EtFermeLaPartie()
    {
        var session = PlaySession.Start(Guid.NewGuid(), 1, Now);
        session.Answer(new RoundOutcome(true, true, 1m), 1000, 5, Now);
        session.RecordFailedAttempt(2m, artistFound: true, titleFound: false);

        session.Abandon(Now.AddMinutes(3));

        Assert.Equal((PlayStatus.Abandoned, Now.AddMinutes(3), 1000, 1), (session.Status, session.EndedAt, session.TotalScore, session.AnsweredCount));
        Assert.Null(session.CurrentPosition);
        Assert.Equal(0, session.FailedAttemptsOfCurrentTrack);
        Assert.Equal(0, session.HintLevelOfCurrentTrack);
    }

    [Fact]
    public void Abandon_UnePartieDejaTerminee_OuAbandonnee_EstRefusee()
    {
        var done = PlaySession.Start(Guid.NewGuid(), 1, Now);
        done.Answer(new RoundOutcome(true, true, 1m), 1000, 1, Now);
        var abandoned = PlaySession.Start(Guid.NewGuid(), 1, Now);
        abandoned.Abandon(Now);

        Assert.Throws<InvalidOperationException>(() => done.Abandon(Now));
        Assert.Throws<InvalidOperationException>(() => abandoned.Abandon(Now));
    }
}
