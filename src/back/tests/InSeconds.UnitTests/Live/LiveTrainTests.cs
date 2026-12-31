using InSeconds.Api.Modules.Gameplay.Contracts;
using InSeconds.Api.Modules.Gameplay.Domain;
using InSeconds.Api.Modules.Live.Domain;

namespace InSeconds.UnitTests.Live;

/// <summary>Le train, seconde par seconde : l'heure est celle du test, et chaque joueur « présent » donne signe de vie à chaque pas.</summary>
public class LiveTrainTests
{
    private static readonly LiveTimings Timings = new(TimeSpan.FromSeconds(60), TimeSpan.FromSeconds(5), TimeSpan.FromSeconds(10));
    private static readonly FuzzyAnswerMatcher Matcher = new();
    private static readonly DurationScoringPolicy Scoring = new(DurationScale.Scores, 0);

    private IReadOnlyList<SimulatedPlayer> _simulated = [];
    private readonly LiveTrain _train;
    private readonly Guid _lea = Guid.NewGuid();
    private readonly Guid _tom = Guid.NewGuid();
    private DateTimeOffset _now = new(2026, 12, 23, 18, 0, 0, TimeSpan.Zero);
    private int _loaded;
    private int _renewed;
    private int _playersSeen;

    public LiveTrainTests() => _train = new LiveTrain(new Crowd(this));

    /// <summary>Les faux adversaires du test : ceux de <see cref="_simulated"/>, tels quels.</summary>
    private sealed class Crowd(LiveTrainTests test) : ISimulatedCrowd
    {
        public IReadOnlyList<string> Names(int players)
        {
            test._playersSeen = players;
            return [.. test._simulated.Select(s => s.Pseudo)];
        }

        public IReadOnlyList<SimulatedPlayer> Play(TimeSpan track, int players, double? foundRate)
        {
            test._playersSeen = players;
            return test._simulated;
        }

        public void Renew() => test._renewed++;
    }

    /// <summary>Le temps passe, seconde par seconde ; les joueurs présents relisent l'état, un morceau est préparé dès qu'il en faut un.</summary>
    private void Run(double seconds, params Guid[] present)
    {
        for (var elapsed = 0; elapsed < seconds; elapsed++)
        {
            _now = _now.AddSeconds(1);
            foreach (var player in present)
                _train.See(player, _now);
            Step();
        }
    }

    private void Step()
    {
        _train.Advance(_now, Timings);
        if (_train.TryBeginPreparation(_now))
            _train.Load(Track(++_loaded), _now);
    }

    private void Board(params Guid[] players)
    {
        foreach (var player in players)
            _train.Board(player, player == _lea ? "Léa" : "Tom", _now);
        Step();
    }

    private LiveRefusal Answer(Guid player, bool right = true, decimal seconds = 0.5m, int? stop = null)
    {
        var number = stop ?? _train.Stop!.Number;
        var track = _train.Stop!.Track.Names;
        var refusal = _train.Answer(player, number, seconds, right ? track.Artist : "Autre chose", right ? track.Title : "Rien à voir", Matcher, Scoring, _now);
        Step();
        return refusal;
    }

    private static LiveTrack Track(int id) => new(id, 1000 + id, new TrackNames($"Groupe numéro {id}", $"Chanson numéro {id}"), $"Chanson numéro {id}", null, $"https://cdn.example/{id}.mp3", null);

    [Fact]
    public void ChaqueMorceauJoue_EstAGarder_UneFois_EtLeCinquiemePorteLeTotal()
    {
        _simulated = [new("Zoé (bot)", true, true, 0.5m, 1000, TimeSpan.FromSeconds(1))];
        Board(_lea);
        List<PlayedTrack> played = [];
        for (var stop = 1; stop <= LiveTrain.StopsPerTrip; stop++)
        {
            Run(6, _lea);
            Answer(_lea, right: stop != 2);
            played.AddRange(_train.TakeFinished());
        }

        Assert.Equal(LiveTrain.StopsPerTrip, played.Count);
        Assert.All(played, p => Assert.Equal((_lea, played[0].TripId, true), (p.PlayerId, p.TripId, p.Result.Answered)));
        Assert.Equal([true, false, true, true, true], played.Select(p => p.Result.ArtistCorrect));
        Assert.Equal([null, null, null, null, played.Sum(p => p.Result.Score)], played.Select(p => p.TripScore));
        Assert.Empty(_train.TakeFinished());
    }

    [Fact]
    public void LeTempsEcouleSansReponse_EstGardeAussi_CommeManque()
    {
        Board(_lea);
        Run(6, _lea);
        Run(61, _lea);

        var missed = Assert.Single(_train.TakeFinished());
        Assert.Equal((_lea, false, 0, null), (missed.PlayerId, missed.Result.Answered, missed.Result.Score, missed.TripScore));
    }

    [Fact]
    public void LeRecordABattre_VientDeLaBase_PuisDuTrajetPrecedent_EtNeBaisseJamais()
    {
        _train.Board(_lea, "Léa", _now, best: 1200);
        Step();
        Assert.Equal(1200, _train.Find(_lea)!.BestBefore);

        var total = Trip();
        Assert.True(total > 1200);
        Board(_lea);
        Assert.Equal(total, _train.Find(_lea)!.BestBefore);

        Trip(right: false);
        Board(_lea);
        Assert.Equal(total, _train.Find(_lea)!.BestBefore);
    }

    private static readonly decimal[] Unlock = [1m, 3m, 5m, 10m];

    private LiveRefusal Hint(Guid player, int perTrip = 2, decimal listened = 1m)
    {
        var number = _train.Stop!.Number;
        _train.Listen(player, number, listened, _now);
        return _train.TakeHint(player, number, Unlock, perTrip, _now);
    }

    [Fact]
    public void LIndice_PrendLeNiveauDeLEcouteVue_EtSeFige_SansEntamerLeStockDeuxFois()
    {
        Board(_lea);
        Run(6, _lea);

        Assert.Equal(LiveRefusal.HintLocked, Hint(_lea, listened: 0.5m));
        Assert.Equal(LiveRefusal.None, Hint(_lea, listened: 3m));
        Assert.Equal(LiveRefusal.None, Hint(_lea, listened: 10m));
        Assert.Equal((2, 1), (_train.Find(_lea)!.HintLevel, _train.Find(_lea)!.HintsUsed));

        Answer(_lea, seconds: 10m);
        Assert.Equal(LiveRefusal.AlreadyAnswered, _train.TakeHint(_lea, _train.Stop!.Number, Unlock, 2, _now));
    }

    [Fact]
    public void LeStockDIndices_VautPourTouteLaPartie_EtRepartAvecLaSuivante()
    {
        Board(_lea);
        for (var stop = 1; stop <= LiveTrain.StopsPerTrip; stop++)
        {
            Run(6, _lea);
            Assert.Equal(stop <= 2 ? LiveRefusal.None : LiveRefusal.HintLimitReached, Hint(_lea));
            Assert.Equal(stop <= 2 ? 1 : 0, _train.Find(_lea)!.HintLevel);
            Answer(_lea, seconds: 1m);
        }

        Board(_lea);
        Run(6, _lea);
        Assert.Equal(LiveRefusal.None, Hint(_lea));
        Assert.Equal(1, _train.Find(_lea)!.HintsUsed);
    }

    private int Trip(bool right = true)
    {
        for (var stop = 1; stop <= LiveTrain.StopsPerTrip; stop++)
        {
            Run(6, _lea);
            Answer(_lea, right);
        }

        return _train.Find(_lea)!.TotalScore;
    }

    [Fact]
    public void QuiRelanceUnePartie_ResteParmiCeuxQuiOntRepondu_TantQueLesAutresCherchent()
    {
        Board(_tom);
        for (var stop = 1; stop < LiveTrain.StopsPerTrip; stop++)
        {
            Run(6, _tom);
            Answer(_tom);
        }
        Board(_lea);
        Run(6, _lea, _tom);
        Answer(_tom);
        Board(_tom);

        var current = _train.Stop!;
        Assert.True(current.IsOpen);
        Assert.Equal(["Tom"], _train.AnsweredAt(current, _lea, _now).Select(r => r.Pseudo));
        Assert.Equal(2, _train.CountAt(current, _lea, _now, Timings));
    }

    [Fact]
    public void SansJoueur_LeTrainNePartPas_EtNeDemandeAucunMorceau()
    {
        Run(30);

        Assert.Equal(LivePhase.Parked, _train.Phase);
        Assert.Equal(0, _loaded);
    }

    [Fact]
    public void UnJoueurMonte_LeMorceauPartApresLeCompteARebours()
    {
        Board(_lea);
        Assert.Equal(LivePhase.Countdown, _train.Phase);
        Assert.Equal(_now.AddSeconds(5), _train.NextStartsAt);

        Run(4, _lea);
        Assert.Equal(LivePhase.Countdown, _train.Phase);
        Run(1, _lea);

        Assert.Equal(LivePhase.Playing, _train.Phase);
        Assert.Equal(_now.AddSeconds(60), _train.Stop!.EndsAt);
        Assert.Equal(_train.Stop.Number, _train.Find(_lea)!.StopNumber);
    }

    [Fact]
    public void Seul_SaReponseFermeLeMorceau_EtLeSuivantPartCinqSecondesApres()
    {
        Board(_lea);
        Run(5, _lea);

        Assert.Equal(LiveRefusal.None, Answer(_lea));

        Assert.Equal(LivePhase.Countdown, _train.Phase);
        Assert.Equal(_now.AddSeconds(5), _train.NextStartsAt);
        Assert.Equal(1000, _train.Find(_lea)!.TotalScore);
        Run(5, _lea);
        Assert.Equal((LivePhase.Playing, 2), (_train.Phase, _train.Stop!.Number));
    }

    [Fact]
    public void ADeux_LePlusRapideAttendLeDernier()
    {
        Board(_lea, _tom);
        Run(5, _lea, _tom);

        Answer(_lea);
        Run(20, _lea, _tom);

        Assert.Equal(LivePhase.Playing, _train.Phase);
        Assert.Equal(1, _train.WaitingForOthers(_lea, _now, Timings));
        Assert.Equal(0, _train.WaitingForOthers(_tom, _now, Timings));
        Answer(_tom, right: false);
        Assert.Equal(LivePhase.Countdown, _train.Phase);
    }

    [Fact]
    public void LeTempsEcoule_UneReponseManquanteVautZero_EtLeTrainRepart()
    {
        Board(_lea);
        Run(5, _lea);
        Run(61, _lea);
        Assert.Equal(LivePhase.Playing, _train.Phase);

        Run(1, _lea);

        Assert.Equal(LivePhase.Countdown, _train.Phase);
        var result = Assert.Single(_train.Find(_lea)!.Results);
        Assert.Equal((0, false), (result.Score, result.Answered));
        Assert.Equal(LiveRefusal.TrackOver, Answer(_lea));
    }

    [Fact]
    public void UneReponseEnvoyeeALaDerniereSeconde_EstEncoreAcceptee()
    {
        Board(_lea);
        Run(5, _lea);
        Run(61, _lea);

        Assert.Equal(LiveRefusal.None, Answer(_lea));
        Assert.Equal(1000, _train.Find(_lea)!.TotalScore);
    }

    [Fact]
    public void QuiMonteEnCoursDeMorceau_AttendLeSuivant()
    {
        Board(_lea);
        Run(5, _lea);
        Board(_tom);

        Assert.Equal(LiveRefusal.NotPlaying, Answer(_tom));
        Assert.Equal(0, _train.WaitingForOthers(_lea, _now, Timings));
        Answer(_lea);
        Run(5, _lea, _tom);

        Assert.Equal(LiveRefusal.None, Answer(_tom));
        Assert.Single(_train.Find(_tom)!.Results);
        Assert.Equal(2, _train.Find(_tom)!.StopNumber);
    }

    [Fact]
    public void UnJoueurSilencieux_NEstPlusAttendu_EtReprendAuMorceauSuivant()
    {
        Board(_lea, _tom);
        Run(5, _lea, _tom);
        Answer(_lea);

        Run(9, _lea);
        Assert.Equal(LivePhase.Playing, _train.Phase);
        Run(1, _lea);
        Assert.Equal(LivePhase.Countdown, _train.Phase);

        // Tom est encore absent au départ du deuxième morceau : ce morceau ne compte pas dans son trajet.
        Run(5, _lea);
        Assert.Equal(1, _train.Find(_tom)!.StopNumber);
        Answer(_lea);
        Run(5, _lea, _tom);

        Assert.Equal(3, _train.Find(_tom)!.StopNumber);
        Assert.Equal([1], _train.Find(_tom)!.Results.Select(r => r.StopNumber));
    }

    [Fact]
    public void QuiDescend_NEstPlusAttendu()
    {
        Board(_lea, _tom);
        Run(5, _lea, _tom);
        Answer(_lea);

        _train.Leave(_tom);
        Step();

        Assert.Equal(LivePhase.Countdown, _train.Phase);
        Assert.Null(_train.Find(_tom));
    }

    [Fact]
    public void ToutLeMondeDescend_LeTrainSArrete()
    {
        Board(_lea);
        Run(5, _lea);

        _train.Leave(_lea);
        Step();
        Run(30);

        Assert.Equal(LivePhase.Parked, _train.Phase);
        // Le morceau joué, et celui qui se préparait : plus rien ensuite.
        Assert.True(_loaded <= 2);
    }

    [Fact]
    public void CinqMorceaux_LeTrajetEstFini_EtLeTrainNEmmenePlusLeJoueur()
    {
        PlayTrip();

        Assert.True(_train.Find(_lea)!.TripCompleted);
        Assert.Equal(5000, _train.Find(_lea)!.TotalScore);
        Run(10, _lea);
        Assert.Equal(LivePhase.Parked, _train.Phase);
    }

    [Fact]
    public void ResterABord_CommenceUnNouveauTrajet()
    {
        PlayTrip();

        Board(_lea);

        Assert.Empty(_train.Find(_lea)!.Results);
        Run(5, _lea);
        Assert.Equal((LivePhase.Playing, 6), (_train.Phase, _train.Stop!.Number));
    }

    [Fact]
    public void Remonter_EnCoursDeTrajet_NeLePerdPas()
    {
        Board(_lea);
        Run(5, _lea);
        Answer(_lea);

        Board(_lea);

        Assert.Single(_train.Find(_lea)!.Results);
    }

    [Fact]
    public void Piege35_UnPalierSousCeQueLeServeurAVu_EstRefuse()
    {
        Board(_lea);
        Run(5, _lea);
        Assert.Equal(LiveRefusal.None, _train.Listen(_lea, 1, 3m, _now));

        Assert.Equal(LiveRefusal.BelowFloor, Answer(_lea, seconds: 0.5m));
        Assert.Equal(LiveRefusal.None, Answer(_lea, seconds: 3m));
        Assert.Equal(400, _train.Find(_lea)!.TotalScore);
    }

    [Fact]
    public void LePlancherRepartAZero_AuMorceauSuivant()
    {
        Board(_lea);
        Run(5, _lea);
        _train.Listen(_lea, 1, 10m, _now);
        Answer(_lea, seconds: 10m);
        Run(5, _lea);

        Assert.Equal(0, _train.Find(_lea)!.Round.ListenedSeconds);
    }

    [Fact]
    public void DeuxReponsesAuMemeMorceau_LaSecondeEstRefusee()
    {
        Board(_lea, _tom);
        Run(5, _lea, _tom);
        Answer(_lea, right: false);

        Assert.Equal(LiveRefusal.AlreadyAnswered, Answer(_lea));
        Assert.Equal(0, _train.Find(_lea)!.TotalScore);
    }

    [Fact]
    public void DeezerNeRepondPas_LeTrainAttend_EtReessaiePlusTard()
    {
        _train.Board(_lea, "Léa", _now);
        _train.Advance(_now, Timings);
        Assert.True(_train.TryBeginPreparation(_now));
        // Un second téléphone ne prépare pas le même morceau.
        Assert.False(_train.TryBeginPreparation(_now));
        _train.PreparationFailed(_now);
        Assert.False(_train.TryBeginPreparation(_now.AddSeconds(2)));

        Run(8, _lea);

        Assert.Equal(LivePhase.Playing, _train.Phase);
    }

    [Fact]
    public void UnMorceauPretEnRetard_LaisseToutLeTempsAuJoueur()
    {
        _train.Board(_lea, "Léa", _now);
        _train.Advance(_now, Timings);
        _train.TryBeginPreparation(_now);
        _now = _now.AddSeconds(8);
        _train.See(_lea, _now);

        _train.Load(Track(1), _now);
        _train.Advance(_now, Timings);

        Assert.Equal(_now.AddSeconds(60), _train.Stop!.EndsAt);
    }

    [Fact]
    public void UnTelephoneEnVeille_RetrouveSonTrajet_AvecUnCompteARebours()
    {
        Board(_lea);
        Run(5, _lea);
        Answer(_lea);
        Run(5, _lea);

        _now = _now.AddMinutes(3);
        _train.See(_lea, _now);
        Step();

        Assert.Equal(LivePhase.Countdown, _train.Phase);
        Assert.Equal(_now.AddSeconds(5), _train.NextStartsAt);
        Assert.Equal(2, _train.Find(_lea)!.Results.Count);
    }

    [Fact]
    public void SansSigneDeVieDepuisDixMinutes_LeTrajetEstOublie()
    {
        Board(_lea);
        _now = _now.AddMinutes(10);
        Step();

        Assert.Null(_train.Find(_lea));
    }

    [Fact]
    public void LeDernierJoueur_QuiRevientApresDixMinutes_NeRetrouvePasSonTrajet()
    {
        Board(_lea);
        Run(5, _lea);
        Answer(_lea);

        _now = _now.AddMinutes(11);
        _train.See(_lea, _now);

        Assert.Null(_train.Find(_lea));
        _train.Board(_lea, "Léa", _now);
        Assert.Empty(_train.Find(_lea)!.Results);
        Step();
        Assert.Null(_train.Stop);
    }

    [Fact]
    public void UneVeillePendantLeCompteARebours_RelanceUnCompteARebours_EtJetteLExtraitPerime()
    {
        Board(_lea);
        Run(1, _lea);

        // Deux minutes de veille : l'extrait préparé est jeté (piège 14), un autre est demandé, et Léa a son compte à rebours.
        _now = _now.AddMinutes(2);
        _train.See(_lea, _now);
        Step();
        Assert.Equal((LivePhase.Countdown, _now.AddSeconds(5), 2), (_train.Phase, _train.NextStartsAt, _loaded));

        Run(5, _lea);
        Assert.Equal(2, _train.Stop!.Track.TrackId);
    }

    [Fact]
    public void Piege31_UnMorceauPrepareAvantMinuit_NePartPasLeLendemain()
    {
        _now = new DateTimeOffset(2026, 12, 23, 23, 59, 57, TimeSpan.Zero);
        Board(_lea);
        Assert.Equal(1, _loaded);

        Run(6, _lea);

        Assert.Equal(2, _train.Stop!.Track.TrackId);
    }

    [Fact]
    public void LesMorceauxPartis_OuSansExtrait_SontMisDeCote_JusquAuProchainTour()
    {
        Board(_lea);
        Run(5, _lea);
        _train.Exclude(42);
        Assert.Equal([1, 42], _train.SetAside.Order());

        _train.StartNewRound([]);
        Assert.Empty(_train.SetAside);
    }

    private void PlayTrip()
    {
        Board(_lea);
        for (var stop = 0; stop < LiveTrain.StopsPerTrip; stop++)
        {
            Run(5, _lea);
            Answer(_lea);
        }
    }

    [Fact]
    public void LesAutresJoueurs_NeSeVoientQuUneFoisSonPropreResultatConnu()
    {
        Board(_tom, _lea);
        Run(5, _lea, _tom);
        var stop = _train.Stop!;

        Answer(_tom);
        Assert.Empty(_train.OthersAt(stop, _lea, _now, Timings));
        Assert.Equal(["Léa"], _train.OthersAt(stop, _tom, _now, Timings).Select(p => p.Rider.Pseudo));

        Answer(_lea, right: false);
        Assert.Equal(["Tom"], _train.OthersAt(stop, _lea, _now, Timings).Select(p => p.Rider.Pseudo));
    }

    [Fact]
    public void LesAutresJoueurs_SontCeuxDuMemeMorceau_ParOrdreAlphabetique()
    {
        var (zoe, max) = (Guid.NewGuid(), Guid.NewGuid());
        _train.Board(zoe, "Zoé", _now);
        _train.Board(max, "max", _now);
        Board(_lea);
        Run(5, _lea, zoe, max);
        Board(_tom);

        Answer(_lea);

        Assert.Equal(["max", "Zoé"], _train.OthersAt(_train.Stop!, _lea, _now, Timings).Select(p => p.Rider.Pseudo));
    }

    [Fact]
    public void LesAutresJoueurs_GardentLeurResultat_QuandIlsRepartentPourUnTrajet_PasQuandIlsDescendent()
    {
        Board(_tom);
        for (var i = 0; i < 4; i++)
        {
            Run(5, _tom);
            Answer(_tom);
        }
        Board(_lea);
        Run(5, _lea, _tom);
        var stop = _train.Stop!;
        Answer(_tom);
        Board(_tom);
        Assert.Empty(_train.Find(_tom)!.Results);

        Answer(_lea);
        Assert.NotNull(Assert.Single(_train.OthersAt(stop, _lea, _now, Timings)).Result);

        _train.Leave(_tom);
        Assert.Empty(_train.OthersAt(stop, _lea, _now, Timings));
    }

    [Fact]
    public void LeClassementDeLaPartie_CompteLesMorceauxDAvant_JamaisCeluiEnCours()
    {
        Board(_lea, _tom);
        Run(5, _lea, _tom);
        Answer(_tom);
        // Léa cherche encore : Tom a répondu, ses points ne se disent pas (piège 31).
        var line = Assert.Single(_train.BoardAt(_train.Stop!, _lea, _now, Timings));
        Assert.Equal(("Tom", true, 0, 1), (line.Rider.Pseudo, line.Answered, line.Points, line.Since));
        Answer(_lea, right: false);
        var tomScore = _train.Find(_tom)!.TotalScore;
        Assert.True(tomScore > 0);

        Run(5, _lea, _tom);
        line = Assert.Single(_train.BoardAt(_train.Stop!, _lea, _now, Timings));
        Assert.Equal((false, tomScore, 1), (line.Answered, line.Points, line.Since));
    }

    [Fact]
    public void LeClassementDeLaPartie_PartDeZeroAvecCeluiQuiRegarde_EtSuitQuiRepartPourUnTrajet()
    {
        Board(_tom);
        for (var i = 0; i < 4; i++)
        {
            Run(5, _tom);
            Answer(_tom);
        }

        Board(_lea);
        Run(5, _lea, _tom);
        // Les quatre morceaux que Tom a joués sans Léa ne comptent pas pour elle ; pour lui, elle arrive au cinquième.
        Assert.Equal((0, 1), Points(_lea));
        Assert.Equal((0, 5), Points(_tom));
        Answer(_lea, right: false);
        Answer(_tom);
        var fifth = _train.Find(_tom)!.LastResult!.Score;
        Board(_tom);

        Run(5, _lea, _tom);
        Assert.Equal((fifth, 1), Points(_lea));
        Assert.Equal((0, 1), Points(_tom));

        (int, int) Points(Guid viewer)
        {
            var line = Assert.Single(_train.BoardAt(_train.Stop!, viewer, _now, Timings));
            return (line.Points, line.Since);
        }
    }

    [Fact]
    public void LeClassementDeLaPartie_CompteAussiLesFauxAdversaires()
    {
        _simulated = [new("Nina (bot)", true, false, 2m, 275, TimeSpan.FromSeconds(1))];
        Board(_lea);
        Run(5, _lea);
        Assert.Equal((false, 0), Nina());
        Answer(_lea);
        Run(2, _lea);
        Run(5, _lea);
        Assert.Equal(275, Nina().Points);

        Assert.Empty(_train.BoardAt(_train.Stop!, _tom, _now, Timings));

        (bool Answered, int Points) Nina()
        {
            var line = Assert.Single(_train.BoardAt(_train.Stop!, _lea, _now, Timings));
            return (line.Answered, line.Points);
        }
    }

    [Fact]
    public void LesAutresJoueurs_SansLesAbsentsQuOnNAttendPlus()
    {
        var zoe = Guid.NewGuid();
        _train.Board(zoe, "Zoé", _now);
        Board(_lea, _tom);
        Run(5, _lea, _tom, zoe);
        Answer(_lea);

        // Zoé s'est mise en veille, Tom cherche toujours : la liste et le compte disent la même chose.
        Run(11, _lea, _tom);
        var other = Assert.Single(_train.OthersAt(_train.Stop!, _lea, _now, Timings));
        Assert.Equal(("Tom", null), (other.Rider.Pseudo, other.Result));
        Assert.Equal(1, _train.WaitingForOthers(_lea, _now, Timings));
    }

    [Fact]
    public void UnAutreJoueurSansReponseALaFinDuTemps_EstDitSansReponse()
    {
        Board(_lea, _tom);
        Run(5, _lea, _tom);
        var stop = _train.Stop!;
        Answer(_lea);
        Run(63, _lea, _tom);

        Assert.False(Assert.Single(_train.OthersAt(stop, _lea, _now, Timings)).Result!.Answered);
    }

    [Fact]
    public void RemonterPrendLePseudoDuMoment()
    {
        Board(_lea);
        _train.Board(_lea, "Léa2", _now);

        Assert.Equal("Léa2", _train.Find(_lea)!.Pseudo);
    }

    [Fact]
    public void LesTempsMoyens_DisentLaReponseEtLAttenteDesAutres()
    {
        Board(_lea, _tom);
        Run(5, _lea, _tom);
        Run(4, _lea, _tom);
        Answer(_lea);
        Assert.Equal((TimeSpan.FromSeconds(4), null), (_train.Find(_lea)!.AverageAnswer, _train.Find(_lea)!.AverageWait));

        Run(6, _lea, _tom);
        Answer(_tom);
        Assert.Equal((TimeSpan.FromSeconds(4), TimeSpan.FromSeconds(6)), (_train.Find(_lea)!.AverageAnswer, _train.Find(_lea)!.AverageWait));
        Assert.Equal((TimeSpan.FromSeconds(10), TimeSpan.Zero), (_train.Find(_tom)!.AverageAnswer, _train.Find(_tom)!.AverageWait));
    }

    [Fact]
    public void LeTempsEcouleSansReponse_CompteEntier_SansAttente()
    {
        Board(_lea);
        Run(5, _lea);
        Run(63, _lea);

        Assert.Equal((TimeSpan.FromSeconds(60), null), (_train.Find(_lea)!.AverageAnswer, _train.Find(_lea)!.AverageWait));
    }

    [Fact]
    public void LesFauxAdversaires_SontAttendus_PuisLeTrainRepart()
    {
        _simulated = [new("Nina (bot)", true, false, 2m, 500, TimeSpan.FromSeconds(8)), new("Malo (bot)", true, true, 0.5m, 500, TimeSpan.FromSeconds(4))];
        Board(_lea);
        Run(5, _lea);
        var stop = _train.Stop!;
        Assert.Empty(_train.OthersAt(stop, _lea, _now, Timings));

        Answer(_lea);
        Assert.Equal((LivePhase.Playing, 2), (_train.Phase, _train.WaitingForOthers(_lea, _now, Timings)));

        Run(4, _lea);
        var others = _train.OthersAt(stop, _lea, _now, Timings);
        Assert.Equal(["Malo (bot)", "Nina (bot)"], others.Select(o => o.Rider.Pseudo));
        Assert.Equal((true, 0.5m, 500), (others[0].Result!.TitleCorrect, others[0].Result!.ListenedSeconds, others[0].Result!.Score));
        Assert.Equal(3, _train.CountAt(stop, _lea, _now, Timings));
        Assert.Null(others[1].Result);

        Run(4, _lea);
        Assert.Equal((LivePhase.Countdown, 0), (_train.Phase, _train.WaitingForOthers(_lea, _now, Timings)));
        Assert.Equal(TimeSpan.FromSeconds(8), _train.Find(_lea)!.AverageWait);
    }

    [Fact]
    public void LesFauxAdversaires_NeFontNiPartirNiDurerLeTrain_SansVraiJoueur()
    {
        _simulated = [new("Nina (bot)", true, true, 2m, 500, TimeSpan.FromSeconds(30))];
        Run(30);
        Assert.Equal(LivePhase.Parked, _train.Phase);

        Board(_lea);
        Run(5, _lea);
        Answer(_lea);
        _train.Leave(_lea);
        Board(_tom);

        Assert.Equal((LivePhase.Countdown, 0), (_train.Phase, _train.PlayersAt(1)));
    }

    [Fact]
    public void LesFauxAdversaires_NAttendentPasUnJoueurEnVeille_EtNeCherchentPlusUneFoisLeMorceauFerme()
    {
        _simulated = [new("Nina (bot)", true, true, 2m, 500, TimeSpan.FromSeconds(30))];
        Board(_lea);
        Run(5, _lea);
        Answer(_lea);
        Board(_tom);

        Run(9, _tom);
        Assert.Equal(LivePhase.Playing, _train.Phase);
        Run(1, _tom);

        Assert.Equal(LivePhase.Countdown, _train.Phase);
        Assert.NotNull(Assert.Single(_train.OthersAt(_train.Stop!, _lea, _now, Timings)).Result);
    }

    [Fact]
    public void LesFauxAdversaires_SontTiresAuDepartDeChaqueMorceau()
    {
        Board(_lea);
        Run(5, _lea);
        _simulated = [new("Nina (bot)", true, true, 2m, 500, TimeSpan.FromSeconds(8))];
        Answer(_lea);
        Assert.Empty(_train.OthersAt(_train.Stop!, _lea, _now, Timings));

        Run(5, _lea);
        Assert.Single(_train.Stop!.Simulated);
    }

    [Fact]
    public void LesFauxAdversaires_SeVoientAvantQuUnMorceauParte_MemeSansEtreMonte()
    {
        _simulated = [new("Nina (bot)", true, true, 2m, 500, TimeSpan.FromSeconds(8))];

        Assert.Equal("Nina (bot)", Assert.Single(_train.RidersFor(_tom, _now, Timings)).Pseudo);
    }

    [Fact]
    public void LesFauxAdversaires_ComptentLesVraisJoueurs_CeluiQuiRegardeCompris()
    {
        _train.RidersFor(_tom, _now, Timings);
        Assert.Equal(1, _playersSeen);

        Board(_lea);
        _train.RidersFor(_tom, _now, Timings);
        Assert.Equal(2, _playersSeen);

        Run(5, _lea);
        Assert.Equal(1, _playersSeen);
    }

    [Fact]
    public void LesFauxAdversaires_NeComptentPasUnSpectateurQuiAFini_QuandDAutresJouent()
    {
        Board(_lea);
        for (var stop = 0; stop < LiveTrain.StopsPerTrip; stop++)
        {
            Run(Timings.Pause.TotalSeconds, _lea);
            Answer(_lea);
            Run(2, _lea);
        }

        _train.RidersFor(_lea, _now, Timings);
        Assert.Equal(1, _playersSeen);
        Board(_tom);
        _train.RidersFor(_lea, _now, Timings);
        Assert.Equal(1, _playersSeen);
    }

    [Fact]
    public void LesFauxAdversaires_ChangentDeNomsUneFoisLaPartieOubliee()
    {
        Board(_lea);
        Run(5, _lea);
        Answer(_lea);
        Assert.Equal(0, _renewed);

        Run((int)LiveTrain.ForgottenAfter.TotalSeconds + 30);

        Assert.Equal(1, _renewed);
    }

    [Fact]
    public void UnFauxAdversaire_QuiLaisseFilerLeTemps_NEstJamaisDitAvoirRepondu()
    {
        _simulated = [new("Nina (bot)", false, false, 10m, 0, Timings.Track) { Answered = false }];
        Board(_lea);
        Run(5, _lea);
        Answer(_lea);

        Run((int)Timings.Track.TotalSeconds, _lea);

        Assert.Empty(_train.AnsweredAt(_train.Stop!, _lea, _now));
        Assert.False(Assert.Single(_train.OthersAt(_train.Stop!, _lea, _now, Timings)).Result!.Answered);
    }

    [Fact]
    public void LaReactionDUnFauxAdversaire_VientAvecSaReponse()
    {
        _simulated = [new("Nina (bot)", true, true, 0.5m, 1000, TimeSpan.FromSeconds(8)) { Reaction = LiveReactions.Love }];
        Board(_lea);
        Run(5, _lea);
        Answer(_lea);
        Assert.Null(Assert.Single(_train.OthersAt(_train.Stop!, _lea, _now, Timings)).Reaction);

        Run(8, _lea);

        Assert.Equal(LiveReactions.Love, Assert.Single(_train.OthersAt(_train.Stop!, _lea, _now, Timings)).Reaction);
    }

    [Fact]
    public void LaProchaineEcheance_SuitCeQueLeTempsVaChanger()
    {
        Assert.Null(_train.NextDeadline(_now, Timings));

        Board(_lea);
        Assert.Equal(_now.AddSeconds(5), _train.NextDeadline(_now, Timings));

        Run(5, _lea);
        // Le morceau est parti : sans nouvelle de Léa, elle n'est plus attendue dans 10 s.
        Assert.Equal(_now.AddSeconds(10), _train.NextDeadline(_now, Timings));
    }

    [Fact]
    public void LEmpreinte_NeChangeQuAvecCeQueLesJoueursVoient()
    {
        Board(_lea);
        Run(5, _lea);
        var playing = _train.Fingerprint(_now, Timings);

        Run(2, _lea);
        Assert.Equal(playing, _train.Fingerprint(_now, Timings));

        Answer(_lea);
        Assert.NotEqual(playing, _train.Fingerprint(_now, Timings));
    }

    [Fact]
    public void QuiEstABord_SeLitAussiAvantDeMonter_SansLesAbsents()
    {
        Board(_lea);
        Assert.Empty(_train.RidersFor(_lea, _now, Timings));
        Board(_tom);

        Assert.Equal(["Tom"], _train.RidersFor(_lea, _now, Timings).Select(r => r.Pseudo));
        Assert.Equal(["Léa", "Tom"], _train.RidersFor(Guid.NewGuid(), _now, Timings).Select(r => r.Pseudo));

        Run(Timings.Absence.TotalSeconds, _lea);
        Assert.Empty(_train.RidersFor(_lea, _now, Timings));
    }

    [Fact]
    public void TrajetFini_TrainALArret_SeulsLesFauxAdversairesRestentVisibles()
    {
        _simulated = [new("Nina (bot)", true, true, 0.5m, 500, TimeSpan.FromSeconds(1))];
        Board(_lea);
        for (var stop = 0; stop < LiveTrain.StopsPerTrip; stop++)
        {
            Run(Timings.Pause.TotalSeconds, _lea);
            Assert.Equal(["Léa", "Nina (bot)"], _train.RidersFor(_tom, _now, Timings).Select(r => r.Pseudo));
            Answer(_lea);
            Run(2, _lea);
        }

        // Léa regarde encore son résultat : elle est là, mais plus rien ne se joue pour elle.
        Assert.Equal(LivePhase.Parked, _train.Phase);
        Assert.Equal("Nina (bot)", Assert.Single(_train.RidersFor(_tom, _now, Timings)).Pseudo);
    }

    [Fact]
    public void UnVote_SePoseUneFoisSonResultatConnu_SeChange_EtRepartDeRienAuMorceauSuivant()
    {
        Board(_lea, _tom);
        Run(Timings.Pause.TotalSeconds, _lea, _tom);
        var track = _train.Stop!.Track.TrackId;
        Assert.Equal((LiveRefusal.NotPlaying, null), _train.Vote(_lea, 1, LiveVotes.Less, false));

        Answer(_lea);
        // En révélation ensemble, son résultat n'est pas encore connu.
        Assert.Equal((LiveRefusal.NotPlaying, null), _train.Vote(_lea, 1, LiveVotes.Less, true));
        Assert.Equal((LiveRefusal.None, new VoteChange(track, null, LiveVotes.Less)), _train.Vote(_lea, 1, LiveVotes.Less, false));
        Assert.Equal((LiveRefusal.None, null), _train.Vote(_lea, 1, LiveVotes.Less, false));

        var change = _train.Vote(_lea, 1, LiveVotes.More, false).Change!;
        Assert.Equal((1, -1), (change.MoreDelta, change.LessDelta));
        _train.UndoVote(_lea, 1, change);
        Assert.Equal(LiveVotes.Less, _train.Find(_lea)!.Vote);

        Answer(_tom);
        Run(Timings.Pause.TotalSeconds + 1, _lea, _tom);
        Assert.Null(_train.Find(_lea)!.Vote);
        Assert.Equal((LiveRefusal.NotPlaying, null), _train.Vote(_lea, 1, LiveVotes.More, false));
    }

    [Fact]
    public void QuiARepondu_SeSaitAvantSaPropreReponse_SansCeQuIlATrouve()
    {
        Board(_lea, _tom);
        Run(Timings.Pause.TotalSeconds, _lea, _tom);
        Assert.Empty(_train.AnsweredAt(_train.Stop!, _lea, _now));

        Answer(_tom);

        Assert.Equal(["Tom"], _train.AnsweredAt(_train.Stop!, _lea, _now).Select(r => r.Pseudo));
        Assert.Empty(_train.OthersAt(_train.Stop!, _lea, _now, Timings));
    }

    [Fact]
    public void UneReaction_AttendSonPropreResultat_EtSeVoitDesAutresServis()
    {
        Board(_lea, _tom);
        Run(Timings.Pause.TotalSeconds, _lea, _tom);
        var number = _train.Stop!.Number;
        Assert.Equal(LiveRefusal.NotPlaying, _train.React(_tom, number, LiveReactions.Bravo, false));

        Answer(_tom);
        Assert.Equal(LiveRefusal.NotPlaying, _train.React(_tom, number, LiveReactions.Bravo, true));
        Assert.Equal(LiveRefusal.None, _train.React(_tom, number, LiveReactions.Bravo, false));
        Assert.Equal(LiveRefusal.None, _train.React(_tom, number, LiveReactions.Love, false));
        Assert.Equal(LiveRefusal.NotPlaying, _train.React(_tom, number + 1, LiveReactions.Love, false));
        Answer(_lea);

        Assert.Equal(LiveReactions.Love, Assert.Single(_train.OthersAt(_train.Stop!, _lea, _now, Timings)).Reaction);
    }

    [Fact]
    public void RevelationEnsemble_RemonterAvantLaFinDuDernierMorceau_GardeLeTrajet()
    {
        Board(_lea, _tom);
        for (var stop = 1; stop <= LiveTrain.StopsPerTrip; stop++)
        {
            Run(Timings.Pause.TotalSeconds, _lea, _tom);
            Answer(_lea);
            if (stop < LiveTrain.StopsPerTrip)
                Answer(_tom);
        }

        _train.Board(_lea, "Léa", _now, together: true);

        Assert.Equal(LiveTrain.StopsPerTrip, _train.Find(_lea)!.Results.Count);
        Assert.False(_train.Find(_lea)!.TripShown(_train.WithheldStop(true)).Completed);
    }
}
