using System.Net;
using System.Text;
using InSeconds.Deezer;
using InSeconds.UnitTests.Support;

namespace InSeconds.UnitTests.Deezer;

/// <summary>Le chercheur de version jouable : l'ISRC d'abord, puis artiste et titre sous garde-fous ; une panne n'est jamais « sans version » (piège 16).</summary>
public class PlayableVersionFinderTests
{
    private const string Preview = "https://cdnt-preview.dzcdn.net/a.mp3?hdnea=exp=1";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private static DeezerTrack Track(long id, string artist = "Daft Punk", string title = "One More Time", string? preview = Preview, int? duration = 320, int? rank = 100, string? isrc = null) =>
        new(id, artist, title, preview, null, null, rank, 1, null, duration, isrc);

    private static PlayableVersionQuery Original(string? isrc = null, int? duration = 320, string title = "One More Time") =>
        new(1, "Daft Punk", title, duration, isrc);

    private static PlayableVersionFinder Finder(FakeIsrc? isrc = null, FakeSearch? search = null) =>
        new(isrc ?? new FakeIsrc(new TrackMetadataLookup.NotFound()), search ?? new FakeSearch(new SearchLookup.Found([])));

    [Fact]
    public async Task MemeIsrc_RendLeMemeEnregistrement_SansRecherche()
    {
        var isrc = new FakeIsrc(new TrackMetadataLookup.Found(Track(2, isrc: "FRZ039800212")));
        var search = new FakeSearch(new SearchLookup.Found([]));

        var lookup = await Finder(isrc, search).FindAsync(Original("frz039800212"), Ct);

        var found = Assert.IsType<PlayableVersionLookup.Found>(lookup);
        Assert.Equal(2, found.Track.DeezerTrackId);
        Assert.Equal(SubstitutionKind.SameIsrc, found.Kind);
        Assert.Equal(SearchStep.Isrc, found.Step);
        Assert.Equal("FRZ039800212", isrc.LastIsrc);
        Assert.Equal(0, search.Calls);
    }

    [Fact]
    public async Task SansIsrc_JamaisMemeIsrc_RechercheSeulement()
    {
        var isrc = new FakeIsrc(new TrackMetadataLookup.Found(Track(2)));
        var search = new FakeSearch(new SearchLookup.Found([Track(3)]));

        var lookup = await Finder(isrc, search).FindAsync(Original(isrc: null), Ct);

        Assert.Equal(0, isrc.Calls);
        Assert.Equal(SubstitutionKind.CloseVersion, Assert.IsType<PlayableVersionLookup.Found>(lookup).Kind);
    }

    [Theory]
    [InlineData("pas un isrc")]
    [InlineData("FRZ03980021")]
    public async Task IsrcMalForme_NAppellePasDeezerParIsrc(string bad)
    {
        var isrc = new FakeIsrc(new TrackMetadataLookup.Found(Track(2)));

        await Finder(isrc).FindAsync(Original(bad), Ct);

        Assert.Equal(0, isrc.Calls);
    }

    [Fact]
    public async Task MemeIsrcSansExtrait_OuMemeIdentifiant_RepliSurLaRecherche()
    {
        var unplayable = new FakeIsrc(new TrackMetadataLookup.Found(Track(2, preview: null)));
        var itself = new FakeIsrc(new TrackMetadataLookup.Found(Track(1)));
        var search = new FakeSearch(new SearchLookup.Found([Track(3)]));

        Assert.Equal(3, Assert.IsType<PlayableVersionLookup.Found>(await Finder(unplayable, search).FindAsync(Original("FRZ039800212"), Ct)).Track.DeezerTrackId);
        Assert.Equal(3, Assert.IsType<PlayableVersionLookup.Found>(await Finder(itself, search).FindAsync(Original("FRZ039800212"), Ct)).Track.DeezerTrackId);
    }

    [Fact]
    public async Task Piege16_IsrcIndisponible_Indisponible_PasSansVersion_EtPasDeRecherche()
    {
        var search = new FakeSearch(new SearchLookup.Found([Track(3)]));

        var lookup = await Finder(new FakeIsrc(new TrackMetadataLookup.Unavailable()), search).FindAsync(Original("FRZ039800212"), Ct);

        Assert.IsType<PlayableVersionLookup.Unavailable>(lookup);
        Assert.Equal(0, search.Calls);
    }

    [Fact]
    public async Task Piege16_RechercheIndisponible_Indisponible_PasSansVersion() =>
        Assert.IsType<PlayableVersionLookup.Unavailable>(await Finder(search: new FakeSearch(new SearchLookup.Unavailable())).FindAsync(Original(), Ct));

    [Fact]
    public async Task RechercheSansCandidat_SansVersion() =>
        Assert.IsType<PlayableVersionLookup.NoneFound>(await Finder().FindAsync(Original(), Ct));

    [Fact]
    public async Task Piege36_LaRequeteNePorteQueArtisteEtTitre_SansGuillemetInterne()
    {
        var search = new FakeSearch(new SearchLookup.Found([]));

        await Finder(search: search).FindAsync(new PlayableVersionQuery(1, "Guns \"N\" Roses", "Don't Cry"), Ct);

        Assert.Equal(["artist:\"Guns  N  Roses\" track:\"Don't Cry\"", "Guns  N  Roses Don't Cry"], search.Queries);
        Assert.Equal(25, search.LastLimit);
    }

    [Theory]
    [InlineData("We Will Rock You (Remastered 2011)", "We Will Rock You")]
    [InlineData("Song - Remastered 2011", "Song")]
    [InlineData("Song [Live] (Remix)", "Song")]
    [InlineData("(Intro)", "(Intro)")]
    [InlineData("Song (a (b))", "Song")]
    [InlineData("- Live", "- Live")]
    public async Task LaRequete_SansParenthesesNiSuffixDeVersion(string title, string searched)
    {
        var search = new FakeSearch(new SearchLookup.Found([]));

        await Finder(search: search).FindAsync(new PlayableVersionQuery(1, "Queen", title), Ct);

        Assert.Equal([$"artist:\"Queen\" track:\"{searched}\"", $"Queen {searched}"], search.Queries);
    }

    [Fact]
    public async Task RechercheParChampsSansCandidat_LaRechercheLibreLeTrouve_SousLesMemesGardeFous()
    {
        var search = new FakeSearch(new SearchLookup.Found([Track(2, title: "One More Time (Live)")]), new SearchLookup.Found([Track(4, artist: "Un autre"), Track(3)]));

        var found = Assert.IsType<PlayableVersionLookup.Found>(await Finder(search: search).FindAsync(Original(), Ct));

        Assert.Equal((3, SubstitutionKind.CloseVersion), (found.Track.DeezerTrackId, found.Kind));
        Assert.Equal(SearchStep.FreeText, found.Step);
        Assert.Equal(["artist:\"Daft Punk\" track:\"One More Time\"", "Daft Punk One More Time"], search.Queries);
    }

    [Fact]
    public async Task RechercheParChampsQuiTrouve_PasDeRechercheLibre()
    {
        var search = new FakeSearch(new SearchLookup.Found([Track(3)]));

        var lookup = await Finder(search: search).FindAsync(Original(), Ct);

        Assert.Equal(SearchStep.Fields, Assert.IsType<PlayableVersionLookup.Found>(lookup).Step);
        Assert.Equal(1, search.Calls);
    }

    [Fact]
    public async Task Piege16_RechercheLibreIndisponible_Indisponible_PasSansVersion() =>
        Assert.IsType<PlayableVersionLookup.Unavailable>(
            await Finder(search: new FakeSearch(new SearchLookup.Found([]), new SearchLookup.Unavailable())).FindAsync(Original(), Ct));

    [Fact]
    public void TitreFaitDUneSeuleParenthese_CompareEnEntier()
    {
        Assert.False(PlayableVersionFinder.IsCloseVersion(Original(title: "(Intro)"), Track(2, title: "(Outro)")));
        Assert.True(PlayableVersionFinder.IsCloseVersion(Original(title: "(Intro)"), Track(2, title: "(intro)")));
    }

    [Theory]
    [InlineData("Milk Coffee and Sugar", "Milk Coffee & Sugar", true)]
    [InlineData("Simon et Garfunkel", "Simon & Garfunkel", true)]
    [InlineData("Milk Coffee and Sugar", "Coffee", false)]
    [InlineData("And One", "One", false)]
    public void LesMotsDeLiaisonDUnArtiste_NeComptentPas(string original, string candidate, bool same) =>
        Assert.Equal(same, PlayableVersionFinder.IsCloseVersion(new PlayableVersionQuery(1, original, "T"), Track(2, candidate, "T")));

    [Theory]
    [InlineData("One More Time (Live)", true)]
    [InlineData("Autre chose", false)]
    public async Task SansVersion_DitSiDeezerEnAUneRefusee(string title, bool refused)
    {
        var search = new FakeSearch(new SearchLookup.Found([Track(3, title: title)]), new SearchLookup.Found([]));

        Assert.Equal(new PlayableVersionLookup.NoneFound(refused), await Finder(search: search).FindAsync(Original(), Ct));
    }

    [Theory]
    [InlineData("One More Time (Reprise)", 250, false)]
    [InlineData("One More Time (Slowed + Reverb)", 360, false)]
    [InlineData("One More Time (Extended Mix)", 325, true)]
    [InlineData("One More Time", 360, true)]
    [InlineData("One More Time (Remastered 2011)", 360, true)]
    public void UnePrecisionEnPlus_NAPasLaToleranceLarge(string title, int duration, bool accepted) =>
        Assert.Equal(accepted, PlayableVersionFinder.IsCloseVersion(Original(), Track(3, title: title, duration: duration)));

    [Theory]
    [InlineData("Asaf Avidan & the Mojos", "One Day", "Asaf Avidan", "One Day", 213, true)]
    [InlineData("Tomoyasu Hotei", "Battle", "Hotei", "Battle", 213, true)]
    [InlineData("Hotei", "Battle", "Tomoyasu Hotei", "Battle", 213, true)]
    [InlineData("Sia", "Genius", "LSD", "Genius (feat. Sia, Diplo & Labrinth)", 213, true)]
    [InlineData("Pink Floyd", "Another Brick In The Wall (2001 Remastered Version)", "Pink Floyd", "Another Brick in the Wall, Pt. 2", 213, true)]
    [InlineData("Tomoyasu Hotei", "Battle", "Hotei", "Battle", 230, false)] // partiel : durée stricte
    [InlineData("Pink Floyd", "Another Brick", "Pink Floyd", "Another Brick, Pt. 1", 160, false)]
    [InlineData("The Who", "Song", "Who", "Song", 213, false)]
    [InlineData("Sia", "Genius", "LSD", "Genius (feat. Diplo)", 213, false)]
    [InlineData("Daft Punk", "Song", "Daft Punk", "Song Again", 213, false)]
    public void ConcordancePartielle_SeulementAvecUneDureePresqueIdentique(string artist, string title, string candidateArtist, string candidateTitle, int duration, bool accepted) =>
        Assert.Equal(accepted, PlayableVersionFinder.IsCloseVersion(new PlayableVersionQuery(1, artist, title, 213), Track(2, candidateArtist, candidateTitle, duration: duration)));

    // ---------- Garde-fous de la version proche ----------

    [Theory]
    [InlineData("Daft Punk", "One More Time", 320, true)]
    [InlineData("daft punk", "ONE MORE TIME", 315, true)]
    [InlineData("Daft Punk", "One More Time", 381, false)] // durée hors des 60 s
    [InlineData("Daft Punk", "One More Time", 380, true)] // pile à la tolérance
    [InlineData("Daft Punk", "One More Time (Remastered 2011)", 320, true)] // remaster accepté
    [InlineData("Daft Punk", "One More Time - Remastered", 320, true)]
    [InlineData("Daft Punk", "One More Time (Live)", 320, false)]
    [InlineData("Daft Punk", "One More Time (Sped Up)", 320, false)]
    [InlineData("Daft Punk", "One More Time (Karaoke Version)", 320, false)]
    [InlineData("Daft Punk", "One More Time (Acoustic)", 320, false)]
    [InlineData("Daft Punk", "One More Time (Tribute to Daft Punk)", 320, false)]
    [InlineData("Daft Punk", "One More Time (Instrumental)", 320, false)]
    [InlineData("Daft Punk", "One More Time (Cover)", 320, false)]
    [InlineData("Daft Punk", "One More Time (Demo)", 320, false)]
    [InlineData("Daft Punk", "One More Time - Unplugged", 320, false)]
    [InlineData("Daft Punk", "One More Time - Piano Version", 320, false)]
    [InlineData("Daft Punk", "One More Time (Radio Remix)", 320, false)]
    [InlineData("Daft Punk", "One More Time (Radio Edit)", 320, true)] // « edit » n'est pas un mot exclu
    [InlineData("Daft Punks", "One More Time", 320, false)] // artiste différent
    [InlineData("Daft Punk", "One More Time Again", 320, false)] // autre titre
    [InlineData("Daft Punk", "Alive 2007", 320, false)]
    public void Garde_fous_de_la_version_proche(string artist, string title, int duration, bool accepted) =>
        Assert.Equal(accepted, PlayableVersionFinder.IsCloseVersion(Original(), Track(2, artist, title, duration: duration)));

    [Fact]
    public void LOriginalQuiPorteLeMot_LeCandidatPeutLePorter()
    {
        var original = Original(title: "Song (Live at Wembley)");

        Assert.True(PlayableVersionFinder.IsCloseVersion(original, Track(2, title: "Song (Live)")));
        Assert.False(PlayableVersionFinder.IsCloseVersion(original, Track(2, title: "Song (Live) (Remix)")));
    }

    [Fact]
    public void MotDansUnAutreMot_NeCompte_Pas()
    {
        // « alive » contient « live » mais n'est pas le mot.
        Assert.True(PlayableVersionFinder.IsCloseVersion(Original(title: "Alive"), Track(2, title: "Alive")));
        Assert.True(PlayableVersionFinder.IsCloseVersion(Original(title: "Deliver Us"), Track(2, title: "Deliver Us")));
    }

    [Fact]
    public void DureeInconnueChezLOriginal_PasJugeeSurLaDuree_InconnueChezLeCandidat_Refusee()
    {
        Assert.True(PlayableVersionFinder.IsCloseVersion(Original(duration: null), Track(2, duration: 10)));
        Assert.False(PlayableVersionFinder.IsCloseVersion(Original(), Track(2, duration: null)));
    }

    [Fact]
    public void LaToleranceDeLaRequeteEstRespectee() =>
        Assert.False(PlayableVersionFinder.IsCloseVersion(Original() with { DurationToleranceSeconds = 2 }, Track(2, duration: 324)));

    [Fact]
    public async Task PlusieursCandidats_LaDureeLaPlusProche_PuisLeRang()
    {
        var search = new FakeSearch(new SearchLookup.Found([
            Track(2, duration: 328, rank: 900), Track(3, duration: 321, rank: 10), Track(4, duration: 321, rank: 500),
            Track(5, preview: null, duration: 320, rank: 999), Track(1, duration: 320, rank: 999)]));

        var lookup = await Finder(search: search).FindAsync(Original(), Ct);

        Assert.Equal(4, Assert.IsType<PlayableVersionLookup.Found>(lookup).Track.DeezerTrackId);
    }

    [Fact]
    public async Task ArtisteOuTitreVide_SansVersion_SansAppel()
    {
        var search = new FakeSearch(new SearchLookup.Found([Track(3)]));

        Assert.IsType<PlayableVersionLookup.NoneFound>(await Finder(search: search).FindAsync(new PlayableVersionQuery(1, " ", "T"), Ct));
        Assert.Equal(0, search.Calls);
    }

    // ---------- Client : lecture par ISRC et champ isrc ----------

    [Fact]
    public async Task Client_LitLIsrcDuMorceau_EtLeNormalise()
    {
        var client = ClientFor("""{"id":9,"title":"T","artist":{"id":1,"name":"A"},"isrc":" frz039800212 ","duration":200}""");

        var lookup = Assert.IsType<TrackMetadataLookup.Found>(await client.GetTrackAsync(9, Ct));

        Assert.Equal("FRZ039800212", lookup.Track.Isrc);
    }

    [Fact]
    public async Task Client_IsrcIllisible_Vide() =>
        Assert.Null(Assert.IsType<TrackMetadataLookup.Found>(await ClientFor("""{"id":9,"title":"T","artist":{"name":"A"},"isrc":"zzz"}""").GetTrackAsync(9, Ct)).Track.Isrc);

    [Fact]
    public async Task Client_LectureParIsrc_RendLIdentifiantDeLaReponse()
    {
        var handler = Json("""{"id":77,"title":"T","artist":{"name":"A"},"preview":"https://p/x.mp3","isrc":"FRZ039800212"}""");

        var lookup = await new DeezerClient(new HttpClient(handler) { BaseAddress = new Uri("https://api.deezer.com") }, new CapturingLogger<DeezerClient>())
            .GetTrackByIsrcAsync("frz039800212", Ct);

        Assert.Equal("/track/isrc:FRZ039800212", handler.LastRequest!.RequestUri!.PathAndQuery);
        Assert.Equal(77, Assert.IsType<TrackMetadataLookup.Found>(lookup).Track.DeezerTrackId);
    }

    [Fact]
    public async Task Client_IsrcMalForme_NAppellePas_EtRendNonTrouve()
    {
        var handler = Json("{}");

        var lookup = await new DeezerClient(new HttpClient(handler) { BaseAddress = new Uri("https://api.deezer.com") }, new CapturingLogger<DeezerClient>())
            .GetTrackByIsrcAsync("../etc", Ct);

        Assert.IsType<TrackMetadataLookup.NotFound>(lookup);
        Assert.Null(handler.LastRequest);
    }

    [Theory]
    [InlineData("""{"error":{"type":"DataException","message":"no data","code":800}}""", typeof(TrackMetadataLookup.NotFound))]
    [InlineData("""{"error":{"type":"Exception","message":"Quota limit exceeded","code":4}}""", typeof(TrackMetadataLookup.Unavailable))]
    [InlineData("""{"error":{"type":"Exception","message":"Service busy","code":700}}""", typeof(TrackMetadataLookup.Unavailable))]
    [InlineData("{}", typeof(TrackMetadataLookup.Unavailable))]
    public async Task Piege16_Client_LectureParIsrc_800ToutSeulEstNonTrouve(string body, Type expected)
    {
        var lookup = await new DeezerClient(new HttpClient(Json(body)) { BaseAddress = new Uri("https://api.deezer.com") }, new CapturingLogger<DeezerClient>())
            .GetTrackByIsrcAsync("FRZ039800212", Ct);

        Assert.IsType(expected, lookup);
    }

    [Fact]
    public async Task Client_LectureParIsrc_ErreurHttp_Indisponible()
    {
        var handler = new StubHttpHandler((_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.InternalServerError)));

        var lookup = await new DeezerClient(new HttpClient(handler) { BaseAddress = new Uri("https://api.deezer.com") }, new CapturingLogger<DeezerClient>())
            .GetTrackByIsrcAsync("FRZ039800212", Ct);

        Assert.IsType<TrackMetadataLookup.Unavailable>(lookup);
    }

    private static DeezerClient ClientFor(string body) =>
        new(new HttpClient(Json(body)) { BaseAddress = new Uri("https://api.deezer.com") }, new CapturingLogger<DeezerClient>());

    private static StubHttpHandler Json(string body) =>
        new((_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(body, Encoding.UTF8, "application/json") }));

    private sealed class FakeIsrc(TrackMetadataLookup answer) : ITrackIsrcLookup
    {
        public int Calls { get; private set; }

        public string? LastIsrc { get; private set; }

        public Task<TrackMetadataLookup> GetTrackByIsrcAsync(string isrc, CancellationToken ct = default)
        {
            Calls++;
            LastIsrc = isrc;
            return Task.FromResult(answer);
        }
    }

    private sealed class FakeSearch(params SearchLookup[] answers) : ITrackSearch
    {
        public int Calls => Queries.Count;

        public List<string> Queries { get; } = [];

        public int LastLimit { get; private set; }

        public Task<SearchLookup> SearchAsync(string query, int limit, CancellationToken ct = default)
        {
            Queries.Add(query);
            LastLimit = limit;
            return Task.FromResult(answers[Math.Min(Queries.Count, answers.Length) - 1]);
        }
    }

    [Theory]
    [InlineData("Daft Punk", "One More Time", 320, "Daft Punk", "One More Time", 320, "")]
    [InlineData("Daft Punk", "One More Time", 320, "Daft Punk", "One More Time", 321, "")]
    [InlineData("Queen", "We Will Rock You", 122, "Queen", "We Will Rock You (Remastered 2011)", 122, "remaster")]
    [InlineData("Pink Floyd", "Another Brick in the Wall", 238, "Pink Floyd", "Another Brick in the Wall, Pt. 2", 239, "numbered_part")]
    [InlineData("Asaf Avidan & the Mojos", "One Day", 220, "Asaf Avidan", "One Day", 221, "partial_artist")]
    [InlineData("Daft Punk", "One More Time", 320, "Daft Punk", "One More Time", 390, "large_gap")]
    public void Reasons_DisentPourquoiCeNEstPasUnTitreIdentique(string oArtist, string oTitle, int oSeconds, string rArtist, string rTitle, int rSeconds, string expected) =>
        Assert.Equal(expected, string.Join(',', PlayableVersionFinder.Reasons(oArtist, oTitle, oSeconds, rArtist, rTitle, rSeconds)));
}
