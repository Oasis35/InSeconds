using InSeconds.Api.Modules.Catalogue.Domain;

namespace InSeconds.UnitTests.Catalogue;

/// <summary>Le domaine d'un candidat du sas : création, priorité, lecture chez Deezer, mise à l'écart, conditions d'ajout.</summary>
public class CandidateTests
{
    private static readonly DateTimeOffset T0 = new(2026, 11, 11, 10, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset T1 = T0.AddMinutes(5);

    private static TrackMetadata Metadata(PreviewStatus preview = PreviewStatus.Available) =>
        new(321, "Prince", "Kiss", "abc", 1986, 839_000, preview, 77);

    private static Candidate ReadCandidate(PreviewStatus preview = PreviewStatus.Available)
    {
        var candidate = Candidate.Create(321, "A", T0);
        candidate.RecordRead(Metadata(preview), T1);
        return candidate;
    }

    private static TrackMetadata WithArtist(long? artistId) => new(321, "Prince", "Kiss", "abc", 1986, 839_000, PreviewStatus.Available, 77, artistId);

    [Fact]
    public void Lecture_NoteLArtisteDeezer_SansFansTantQueDeezerNeLesADonnes()
    {
        var candidate = Candidate.Create(321, null, T0);
        candidate.RecordRead(WithArtist(27), T1);

        Assert.Equal(27, candidate.ArtistId);
        Assert.Null(candidate.ArtistFans);
        Assert.True(candidate.NeedsArtistFans);
        Assert.False(candidate.NeedsTrackRead);
    }

    [Fact]
    public void Fans_ZeroEstUneReponse_NonNegatif()
    {
        var candidate = Candidate.Create(321, null, T0);
        candidate.RecordRead(WithArtist(27), T1);

        candidate.RecordArtistFans(0);
        Assert.Equal(0, candidate.ArtistFans);
        Assert.False(candidate.NeedsArtistFans);

        candidate.RecordArtistFans(-5);
        Assert.Equal(0, candidate.ArtistFans);
    }

    [Fact]
    public void Relecture_MemeArtiste_GardeSesFans_AutreArtiste_Les_Oublie()
    {
        var candidate = Candidate.Create(321, null, T0);
        candidate.RecordRead(WithArtist(27), T1);
        candidate.RecordArtistFans(4_000_000);

        candidate.RecordRead(WithArtist(27), T1.AddHours(1));
        Assert.Equal(4_000_000, candidate.ArtistFans);

        candidate.RecordRead(WithArtist(99), T1.AddHours(2));
        Assert.Null(candidate.ArtistFans);
        Assert.Equal(99, candidate.ArtistId);
    }

    [Fact]
    public void ARelire_PasLuOuLuSansArtiste_EtJamaisUnEcarteNiUnIntrouvable()
    {
        var pending = Candidate.Create(321, null, T0);
        Assert.True(pending.NeedsTrackRead);
        Assert.False(pending.NeedsArtistFans);

        var withoutArtist = Candidate.Create(322, null, T0);
        withoutArtist.RecordRead(WithArtist(null), T1);
        Assert.True(withoutArtist.NeedsTrackRead);

        var dismissed = Candidate.Create(323, null, T0);
        dismissed.RecordRead(WithArtist(27), T1);
        dismissed.SetDismissed(true, T1);
        Assert.False(dismissed.NeedsArtistFans);

        var notFound = Candidate.Create(324, null, T0);
        notFound.RecordNotFound(T1);
        Assert.False(notFound.NeedsArtistFans);
        Assert.False(notFound.NeedsTrackRead);
    }

    [Fact]
    public void Suggestion_GardeLeNombreDePlaylists_SeulementPourUneSuggestion()
    {
        Assert.Equal(3, Candidate.CreateSuggested(321, T0, 3).PlaylistCount);
        Assert.Null(Candidate.CreateSuggested(321, T0).PlaylistCount);
        Assert.Null(Candidate.Create(321, null, T0).PlaylistCount);
    }

    [Fact]
    public void Creation_EstEnAttenteDeLecture_SansDonneesDeDeezer()
    {
        var candidate = Candidate.Create(321, null, T0);

        Assert.Equal(321, candidate.DeezerTrackId);
        Assert.Equal(CandidateStatus.Pending, candidate.Status);
        Assert.Null(candidate.Priority);
        Assert.Null(candidate.Artist);
        Assert.Equal(T0, candidate.CreatedAt);
        Assert.False(candidate.IsDismissed);
        Assert.False(candidate.CanBeAdded(T1));
    }

    [Fact]
    public void Creation_RefuseUnIdentifiantNul()
    {
        Assert.Throws<ArgumentOutOfRangeException>(() => Candidate.Create(0, null, T0));
    }

    [Theory]
    [InlineData("A", "A")]
    [InlineData("b", "B")]
    [InlineData(" c ", "C")]
    [InlineData("", null)]
    [InlineData(null, null)]
    public void Priorite_EstNormalisee(string? given, string? expected)
    {
        Assert.Equal(expected, Candidate.Create(1, given, T0).Priority);
    }

    [Theory]
    [InlineData("D")]
    [InlineData("AB")]
    [InlineData("1")]
    public void Priorite_AutreQueABC_EstRefusee(string priority)
    {
        Assert.False(Candidate.IsValidPriority(priority));
        Assert.Throws<ArgumentException>(() => Candidate.Create(1, priority, T0));
    }

    [Fact]
    public void Lecture_PrendLesInformationsDeDeezer()
    {
        var candidate = ReadCandidate();

        Assert.Equal(CandidateStatus.Ready, candidate.Status);
        Assert.Equal("Prince", candidate.Artist);
        Assert.Equal("Kiss", candidate.Title);
        Assert.Equal("abc", candidate.CoverHash);
        Assert.Equal((short)1986, candidate.ReleaseYear);
        Assert.Equal(839_000, candidate.Rank);
        Assert.Equal(PreviewStatus.Available, candidate.PreviewStatus);
        Assert.Equal(77, candidate.AlbumId);
        Assert.Equal(T1, candidate.ReadAt);
    }

    [Fact]
    public void Lecture_MorceauInconnuDeDeezer_EstIntrouvable_EtNePeutPasEtreAjoute()
    {
        var candidate = Candidate.Create(321, "A", T0);

        candidate.RecordNotFound(T1);

        Assert.Equal(CandidateStatus.NotFound, candidate.Status);
        Assert.Equal(T1, candidate.ReadAt);
        Assert.False(candidate.CanBeAdded(T1));
    }

    [Fact]
    public void ToMetadata_RedonneLeMorceauTelQueLePoolLeGarde()
    {
        var metadata = ReadCandidate().ToMetadata();

        Assert.Equal(Metadata(), metadata);
    }

    [Fact]
    public void PeutEtreAjoute_SeulementLuAvecExtraitNiEcarteNiEnCoursDAjout()
    {
        Assert.True(ReadCandidate().CanBeAdded(T1));
        Assert.False(ReadCandidate(PreviewStatus.Missing).CanBeAdded(T1));

        var dismissed = ReadCandidate();
        dismissed.SetDismissed(true, T1);
        Assert.False(dismissed.CanBeAdded(T1));

        var adding = ReadCandidate();
        adding.RequestAdd(T1);
        Assert.False(adding.CanBeAdded(T1));
        Assert.True(adding.IsAdding(T1));
    }

    [Fact]
    public void UneDemandeDAjoutSansSuite_EstPerdueApresLeDelai_EtLeCandidatPeutEtreRedemande()
    {
        var candidate = ReadCandidate();
        candidate.RequestAdd(T1);

        var later = T1 + Candidate.AddRequestTimeout;

        Assert.False(candidate.IsAdding(later));
        Assert.True(candidate.CanBeAdded(later));
    }

    [Fact]
    public void Ecarter_GardeLaPremiereDate_EtRemettreLaVide()
    {
        var candidate = ReadCandidate();

        candidate.SetDismissed(true, T0);
        candidate.SetDismissed(true, T1);
        Assert.Equal(T0, candidate.DismissedAt);
        Assert.True(candidate.IsDismissed);

        candidate.SetDismissed(false, T1);
        Assert.Null(candidate.DismissedAt);
        Assert.True(candidate.CanBeAdded(T1));
    }

    [Fact]
    public void Priorite_PeutEtrePoseeEtRetiree()
    {
        var candidate = Candidate.Create(1, null, T0);

        candidate.SetPriority("b");
        Assert.Equal("B", candidate.Priority);

        candidate.SetPriority(null);
        Assert.Null(candidate.Priority);
    }

    [Fact]
    public void Vote_SeSoumetEtSeRetire_SansBougerLaDateDOuverture()
    {
        var candidate = ReadCandidate();
        Assert.False(candidate.IsInVote);

        candidate.OpenVote(T1);
        candidate.OpenVote(T1.AddHours(1));

        Assert.True(candidate.IsInVote);
        Assert.Equal(T1, candidate.VoteOpenedAt);
        candidate.CloseVote();
        Assert.False(candidate.IsInVote);
    }

    [Fact]
    public void Vote_SeulUnCandidatLuAvecExtraitNonEcarteEstVotable()
    {
        Assert.True(ReadCandidate().CanBeVotedOn(T1));
        Assert.False(ReadCandidate(PreviewStatus.Missing).CanBeVotedOn(T1));
        Assert.False(Candidate.Create(1, null, T0).CanBeVotedOn(T1));
        var dismissed = ReadCandidate();
        dismissed.SetDismissed(true, T1);
        Assert.False(dismissed.CanBeVotedOn(T1));
    }

    [Fact]
    public void Voix_ChangerDAvisMetLaDateAJour_LeMemeChoixNeChangeRien()
    {
        var vote = new CandidateVote(1, Guid.NewGuid(), VoteChoice.Yes, T0);

        vote.Change(VoteChoice.Yes, T1);
        Assert.Equal(T0, vote.UpdatedAt);
        vote.Change(VoteChoice.No, T1);

        Assert.Equal((VoteChoice.No, T0, T1), (vote.Choice, vote.VotedAt, vote.UpdatedAt));
    }

    [Theory]
    [InlineData("yes", true, VoteChoice.Yes)]
    [InlineData("no", true, VoteChoice.No)]
    [InlineData("unknown", true, VoteChoice.DoesNotKnow)]
    [InlineData("Yes", false, default(VoteChoice))]
    [InlineData(null, false, default(VoteChoice))]
    public void Choix_ParseLesTroisNomsExactementEtLesRenomme(string? name, bool valid, VoteChoice expected)
    {
        Assert.Equal(valid, InSeconds.Api.Modules.Catalogue.Application.VoteChoices.TryParse(name, out var choice));
        if (valid)
        {
            Assert.Equal(expected, choice);
            Assert.Equal(name, InSeconds.Api.Modules.Catalogue.Application.VoteChoices.Name(choice));
        }
    }

    [Fact]
    public void HistoriqueDesVotes_NoteLaDecisionPuisLaRemetEnAttente()
    {
        var history = new CandidateVoteHistory(Guid.NewGuid(), 5, "A", "T", VoteChoice.Yes, T0);

        history.ChangeChoice(VoteChoice.No);
        history.Decide(ProposalOutcome.Dismissed, T1);
        Assert.Equal((VoteChoice.No, ProposalOutcome.Dismissed, (DateTimeOffset?)T1), (history.Choice, history.Outcome, history.DecidedAt));

        history.Decide(ProposalOutcome.Pending, T1);
        Assert.Null(history.DecidedAt);
    }

    private static Candidate Fresh() => Candidate.Create(321, null, T0);

    [Fact]
    public void RechercheDeClip_Trouve_PoseLIdentifiant_UnEssaiDePlus()
    {
        var candidate = Fresh();

        candidate.RecordClipSearch(ClipState.Found, "abcdefghijk", T1);

        Assert.Equal("abcdefghijk", candidate.YoutubeVideoId);
        Assert.Equal(ClipState.Found, candidate.YoutubeState);
        Assert.Equal(T1, candidate.YoutubeCheckedAt);
        Assert.Equal(1, candidate.YoutubeSearchAttempts);
    }

    [Fact]
    public void RechercheDeClip_Introuvable_N_A_JamaisDIdentifiant()
    {
        var candidate = Fresh();

        candidate.RecordClipSearch(ClipState.Missing, "abcdefghijk", T1);

        Assert.Null(candidate.YoutubeVideoId);
        Assert.Equal(ClipState.Missing, candidate.YoutubeState);
        Assert.Equal(1, candidate.YoutubeSearchAttempts);
    }

    [Fact]
    public void RechercheDeClip_TrouveOuAmbigu_ExigeUnIdentifiant()
    {
        Assert.Throws<ArgumentException>(() => Fresh().RecordClipSearch(ClipState.Found, null, T1));
        Assert.Throws<ArgumentException>(() => Fresh().RecordClipSearch(ClipState.Ambiguous, "", T1));
        Assert.Throws<ArgumentOutOfRangeException>(() => Fresh().RecordClipSearch(ClipState.Cleared, null, T1));
    }

    [Fact]
    public void RechercheDeClip_IntrouvableDeNouveau_CompteUnSecondEssai()
    {
        var candidate = Fresh();
        candidate.RecordClipSearch(ClipState.Missing, null, T1);

        candidate.RecordClipSearch(ClipState.Missing, null, T1.AddDays(7));

        Assert.Equal(Candidate.ClipMaxAttempts, candidate.YoutubeSearchAttempts);
    }

    [Fact]
    public void RechercheDeClip_SansEffetSurUnClipPoseOuRetireParLAdmin()
    {
        var posed = Fresh();
        posed.SetClip("abcdefghijk", T1);
        var removed = Fresh();
        removed.RemoveClip(T1);

        posed.RecordClipSearch(ClipState.Ambiguous, "zzzzzzzzzzz", T1.AddDays(1));
        removed.RecordClipSearch(ClipState.Found, "zzzzzzzzzzz", T1.AddDays(1));

        Assert.False(posed.CanRecordClipSearch);
        Assert.Equal("abcdefghijk", posed.YoutubeVideoId);
        Assert.Equal(ClipState.Found, posed.YoutubeState);
        Assert.Equal(ClipState.Cleared, removed.YoutubeState);
        Assert.Null(removed.YoutubeVideoId);
    }

    [Fact]
    public void RegleDeRetentative_SeptJoursEtDeuxEssais()
    {
        Assert.Equal(TimeSpan.FromDays(7), Candidate.ClipRetryDelay);
        Assert.Equal(2, Candidate.ClipMaxAttempts);
    }
}
