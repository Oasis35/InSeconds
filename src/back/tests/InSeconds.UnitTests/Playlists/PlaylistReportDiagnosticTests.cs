using InSeconds.Api.Modules.Playlists.Application;

namespace InSeconds.UnitTests.Playlists;

/// <summary>Le texte de <c>diagnostic.txt</c>, la pièce jointe d'un signalement de problème sur une playlist.</summary>
public class PlaylistReportDiagnosticTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 22, 14, 5, 9, TimeSpan.Zero);
    private static readonly Guid Player = Guid.Parse("0b1f6f0e-6f5c-4a55-9d3c-2a1b7c1d2e3f");

    private static readonly AdminPlaylistResponse Deezer = new(
        12, "Road trip", "deezer", null, Now.AddDays(-3), Now.AddDays(-1), Now.AddDays(-1), 4, 9, 7, 1, 300, 110, 188, 3, 2, Now.AddHours(-1), Now.AddHours(1), Gone: false, Stale: false, Searching: false, Problem: true, TitleMasked: false, ShownTitle: "Road trip");

    private static PlaylistReportDiagnostic Diagnostic(AdminPlaylistResponse playlist) => new(
        Now, "4bf92f3577b34da6a3ce929d0e0e4736", Player, "Alice", playlist, 9876543210, "ABCD2345", "https://www.deezer.com/playlist/9876543210",
        "https://inseconds.cc/admin/playlists?playlist=12", [new("Daft Punk", "One More Time", DeezerTrackId: 42), new("Perdu", "Chanson", CanFind: true)],
        new ReportClient("2026-12-20 08:00 (6545ef50)", "fr", "390x844, installée"), "Safari · iPhone");

    [Fact]
    public void Texte_DitTout_SurUneLigneParInformation()
    {
        var lines = Diagnostic(Deezer).Render().Split('\n');

        Assert.Equal(
        [
            "Signalement envoyé le : 2026-12-22 14:05:09 UTC",
            "Trace : 4bf92f3577b34da6a3ce929d0e0e4736",
            "",
            "JOUEUR",
            "Pseudo : Alice",
            "Identifiant du joueur : 0b1f6f0e-6f5c-4a55-9d3c-2a1b7c1d2e3f",
            "",
            "PLAYLIST",
            "Titre : Road trip",
            "Service : Deezer",
            "Identifiant interne : 12",
            "Identifiant Deezer : 9876543210",
            "Lien d'origine : https://www.deezer.com/playlist/9876543210",
            "Dernier défi : 12 (code ABCD2345)",
            "Fiche admin : https://inseconds.cc/admin/playlists?playlist=12",
            "",
            "ÉTAT",
            "Titres annoncés : 300",
            "Titres jouables : 110",
            "Titres muets : 188",
            "Titres remplacés dans le dernier défi : 3",
            "Titres devenus muets dans le dernier défi : 2",
            "Dernière vérification : 2026-12-22 13:05:09 UTC",
            "Source : accessible",
            "",
            "APPLICATION",
            "Version : 2026-12-20 08:00 (6545ef50)",
            "Langue : fr",
            "Appareil : Safari · iPhone, 390x844, installée",
            "",
            "TITRES MUETS (2)",
            "- Daft Punk - One More Time (Deezer 42)",
            "- Perdu - Chanson",
            "",
        ], lines);
    }

    [Fact]
    public void Spotify_DonneLIdentifiantSpotifyEtLeNotre()
    {
        var text = (Diagnostic(Deezer with { Kind = "spotify" }) with { PlaylistId = -123456789, OriginUrl = "https://open.spotify.com/playlist/37i9dQZF1DX8a1tdzq5tbM" }).Render();

        Assert.Contains("Service : Spotify\n", text);
        Assert.Contains("Identifiant de la playlist chez nous : -123456789\n", text);
        Assert.Contains("Identifiant Spotify : 37i9dQZF1DX8a1tdzq5tbM\n", text);
    }

    [Fact]
    public void PlaylistFaiteALaMain_NAPasDeLienDOrigine_NiDeSource()
    {
        var text = (Diagnostic(Deezer with { Kind = "hand" }) with { OriginUrl = null }).Render();

        Assert.Contains("Lien d'origine : aucun\n", text);
        Assert.Contains("Source : aucune (playlist faite à la main)\n", text);
        Assert.DoesNotContain("Identifiant Spotify", text);
    }

    [Theory]
    [InlineData(true, false, 1, "disparue (supprimée ou privée)")]
    [InlineData(false, true, 1, "accessible à la dernière vérification, qui a plus de 24 h")]
    [InlineData(false, false, 0, "jamais vérifiée")]
    public void Source_DitSonEtat(bool gone, bool stale, int daysSinceEpoch, string expected)
    {
        // Une source jamais vérifiée porte l'époque Unix.
        var text = Diagnostic(Deezer with { Gone = gone, Stale = stale, CheckedAt = DateTimeOffset.UnixEpoch.AddDays(daysSinceEpoch) }).Render();

        Assert.Contains($"Source : {expected}\n", text);
        Assert.Equal(daysSinceEpoch == 0, text.Contains("Dernière vérification : jamais\n", StringComparison.Ordinal));
    }

    [Fact]
    public void ListeInconnue_EstDite_EtUnCompteurInconnuAussi()
    {
        var text = (Diagnostic(Deezer with { Playable = null }) with { Silent = null, Client = new ReportClient(null, "fr", null), Browser = null }).Render();

        Assert.Contains("Liste pas en mémoire", text);
        Assert.Contains("Titres jouables : inconnu\n", text);
        Assert.Contains("Version : inconnu\n", text);
        Assert.Contains("Appareil : inconnu\n", text);
    }

    [Fact]
    public void Recherche_EnCours_LeDitACoteDesMuets() =>
        Assert.Contains("\nTitres muets : 188 (recherche de versions jouables en cours)\n", Diagnostic(Deezer with { Searching = true }).Render());

    [Fact]
    public void UnTitreOuUnChampDuNavigateur_NAjouteJamaisDeLigne()
    {
        var text = (Diagnostic(Deezer with { Title = "Road\nPseudo : Bob" }) with
        {
            Client = new ReportClient("1\r\nTrace : fausse", "fr", "x"),
            Silent = [new("A\nService : faux", "T", DeezerTrackId: 1)],
        }).Render();

        Assert.DoesNotContain("\nPseudo : Bob", text);
        Assert.DoesNotContain("\nTrace : fausse", text);
        Assert.DoesNotContain("\nService : faux", text);
    }
}
