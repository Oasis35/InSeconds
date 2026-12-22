using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Catalogue.Contracts;
using Microsoft.Extensions.Time.Testing;

namespace InSeconds.UnitTests.Catalogue;

/// <summary>Ce que la file de recherche des versions jouables retient en mémoire : en cours, arrêtée par Deezer, à l'arrêt, ou rien de connu.</summary>
public class SubstitutionActivityTests
{
    private static readonly DateTimeOffset Start = new(2026, 12, 22, 9, 0, 0, TimeSpan.Zero);

    private readonly FakeTimeProvider _time = new(Start);
    private readonly SubstitutionActivity _activity;

    public SubstitutionActivityTests() => _activity = new SubstitutionActivity(_time);

    [Fact]
    public void RienDeConnu_ApresUnRedemarrage() =>
        Assert.Equal((SubstitutionSearchState.Idle, null), _activity.StateOf([1, 2]));

    [Fact]
    public void EnFile_EstEnCours_DepuisLaMiseEnFile()
    {
        _activity.Queued([1, 2], 7);
        _time.Advance(TimeSpan.FromSeconds(40));
        _activity.Settled([1]);

        Assert.Equal((SubstitutionSearchState.Running, Start), _activity.StateOf([2]));
        Assert.Equal([2L], _activity.InProgress().Titles);
        Assert.Equal([7L], _activity.InProgress().DeezerPlaylists);
    }

    [Fact]
    public void UnePlaylistDontTousLesTitresSontTraites_NEstPlusEnCours()
    {
        _activity.Queued([1, 2], 7);
        _activity.Queued([3], 8);
        _activity.Settled([1, 2]);

        Assert.Equal([8L], _activity.InProgress().DeezerPlaylists);
    }

    [Fact]
    public void Piege16_DeezerSansReponse_ArreteLaRecherche_EtUneNouvelleMiseEnFileLaReprend()
    {
        _activity.Queued([1, 2], 7);
        _time.Advance(TimeSpan.FromSeconds(10));
        _activity.Abandoned([1, 2]);
        _time.Advance(TimeSpan.FromHours(1));

        Assert.Equal((SubstitutionSearchState.Unavailable, Start.AddSeconds(10)), _activity.StateOf([1, 2]));
        Assert.Empty(_activity.InProgress().Titles);

        _activity.Queued([1, 2], 7);
        Assert.Equal(SubstitutionSearchState.Running, _activity.StateOf([1, 2]).State);
    }

    [Fact]
    public void UneFileQuiNAvancePlus_EstALArret_PuisRepartAvecUneNouvelleDemande()
    {
        _activity.Queued([1, 2], 7);
        _time.Advance(SubstitutionActivity.StalledAfter);

        Assert.Equal((SubstitutionSearchState.Stalled, Start), _activity.StateOf([1, 2]));
        Assert.Same(SubstitutionsInProgress.None, _activity.InProgress());

        _activity.Queued([1], 7);
        Assert.Equal((SubstitutionSearchState.Running, Start + SubstitutionActivity.StalledAfter), _activity.StateOf([1]));
        // Ce qui attendait dans la file arrêtée est oublié.
        Assert.Equal(SubstitutionSearchState.Idle, _activity.StateOf([2]).State);
    }

    [Fact]
    public void UnePlaylistQuiAttendDerriereUneAutre_ResteEnCours_TantQueLaFileAvance()
    {
        _activity.Queued([1, 2, 3, 4], 7);
        _activity.Queued([50], 8);
        foreach (var id in new long[] { 1, 2, 3 })
        {
            _time.Advance(TimeSpan.FromMinutes(1));
            _activity.Settled([id]);
        }

        Assert.Equal((SubstitutionSearchState.Running, Start), _activity.StateOf([50]));
    }

    [Fact]
    public void UnMessageQuiEchoue_NEstPlusEnCours_MemeQuandUneAutrePlaylistAvance()
    {
        _activity.Queued([1, 2], 7);
        _activity.Queued([50, 51], 8);
        _activity.Forget([1, 2]);
        _time.Advance(TimeSpan.FromMinutes(1));
        _activity.Settled([50]);

        Assert.Equal((SubstitutionSearchState.Idle, null), _activity.StateOf([1, 2]));
        Assert.Equal([8L], _activity.InProgress().DeezerPlaylists);
    }

    [Fact]
    public void LaMemoireEstBornee()
    {
        _activity.Queued([.. Enumerable.Range(1, SubstitutionActivity.MaxEntries).Select(i => (long)i)], 7);
        _activity.Queued([99_999], 8);

        Assert.Equal([99_999L], _activity.InProgress().Titles);
        Assert.Equal([8L], _activity.InProgress().DeezerPlaylists);
    }
}
