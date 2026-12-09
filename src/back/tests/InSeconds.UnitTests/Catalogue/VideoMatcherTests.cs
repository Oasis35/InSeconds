using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Catalogue.Domain;
using InSeconds.YouTube;

namespace InSeconds.UnitTests.Catalogue;

public class VideoMatcherTests
{
    private static ClipTarget Target(string artist = "Daft Punk", string title = "One More Time", int? duration = 320)
        => new(1, artist, title, duration, null);

    private static VideoDetails Video(string id, string title, string channel, int? duration = 320, long? views = 1000)
        => new(id, title, channel, views, duration, null, true);

    [Fact]
    public void Un_seul_resultat_avec_artiste_et_titre_est_trouve()
    {
        var match = VideoMatcher.Choose(Target(), [Video("a", "Daft Punk - One More Time", "Daft Punk")]);

        Assert.Equal(ClipState.Found, match.State);
        Assert.Equal("a", match.VideoId);
    }

    [Fact]
    public void Chaine_Topic_et_titre_seul_est_trouve()
    {
        var match = VideoMatcher.Choose(Target(), [Video("a", "One More Time", "Daft Punk - Topic")]);

        Assert.Equal(ClipState.Found, match.State);
        Assert.Equal("a", match.VideoId);
    }

    [Fact]
    public void Chaine_VEVO_est_un_indice_d_artiste()
    {
        var match = VideoMatcher.Choose(Target(), [Video("a", "One More Time", "DaftPunkVEVO")]);

        Assert.Equal(ClipState.Found, match.State);
    }

    [Fact]
    public void Deux_plausibles_de_durees_proches_sont_ambigus_avec_la_mieux_notee()
    {
        var match = VideoMatcher.Choose(Target(),
        [
            Video("a", "Daft Punk - One More Time", "Daft Punk", 322, views: 10),
            Video("b", "Daft Punk - One More Time (Official Video)", "Daft Punk", 318, views: 5000),
        ]);

        Assert.Equal(ClipState.Ambiguous, match.State);
        Assert.Equal("b", match.VideoId);
    }

    [Fact]
    public void Egalite_parfaite_et_vues_egales_garde_le_premier()
    {
        var match = VideoMatcher.Choose(Target(),
        [
            Video("a", "Daft Punk - One More Time", "Daft Punk", views: null),
            Video("b", "Daft Punk - One More Time", "Daft Punk", views: null),
        ]);

        Assert.Equal(ClipState.Ambiguous, match.State);
        Assert.Equal("a", match.VideoId);
    }

    [Fact]
    public void Resultats_en_double_comptent_pour_un_seul()
    {
        var match = VideoMatcher.Choose(Target(),
        [
            Video("a", "Daft Punk - One More Time", "Daft Punk"),
            Video("a", "Daft Punk - One More Time", "Daft Punk"),
        ]);

        Assert.Equal(ClipState.Found, match.State);
        Assert.Equal("a", match.VideoId);
    }

    [Fact]
    public void Accents_casse_ponctuation_feat_et_official_video_sont_ignores()
    {
        var target = Target("Beyoncé", "Halo", 261);
        var match = VideoMatcher.Choose(target, [Video("a", "BEYONCE: HALO (feat. Someone) [Official Video] (HD)", "beyonce", 261)]);

        Assert.Equal(ClipState.Found, match.State);
        Assert.Equal("a", match.VideoId);
    }

    [Fact]
    public void Accents_cote_video_et_ascii_cote_cible()
    {
        var match = VideoMatcher.Choose(Target("Beyonce", "Halo"), [Video("a", "Beyoncé - Halo", "Beyoncé Official")]);

        Assert.Equal(ClipState.Found, match.State);
    }

    [Fact]
    public void Titre_de_la_cible_avec_parentheses_est_compare_sans_elles()
    {
        var target = Target("Daft Punk", "One More Time (Radio Edit)");
        var match = VideoMatcher.Choose(target, [Video("a", "Daft Punk - One More Time", "Daft Punk")]);

        Assert.Equal(ClipState.Found, match.State);
    }

    [Fact]
    public void Titre_absent_de_la_video_n_est_pas_plausible()
    {
        var match = VideoMatcher.Choose(Target(), [Video("a", "Daft Punk - Harder Better Faster Stronger", "Daft Punk")]);

        Assert.Equal(ClipState.Missing, match.State);
        Assert.Null(match.VideoId);
    }

    [Fact]
    public void Chaine_de_l_artiste_sans_le_titre_dans_la_video_n_est_pas_plausible()
    {
        var match = VideoMatcher.Choose(Target(), [Video("a", "Interview exclusive", "Daft Punk")]);

        Assert.Equal(ClipState.Missing, match.State);
        Assert.Null(match.VideoId);
    }

    [Fact]
    public void Titre_seul_sans_artiste_nulle_part_n_est_pas_plausible()
    {
        var match = VideoMatcher.Choose(Target(), [Video("a", "One More Time", "Some Random Channel")]);

        Assert.Equal(ClipState.Missing, match.State);
    }

    [Fact]
    public void Aucun_resultat_est_manquant()
    {
        var match = VideoMatcher.Choose(Target(), []);

        Assert.Equal(ClipState.Missing, match.State);
        Assert.Null(match.VideoId);
    }

    [Fact]
    public void Duree_absente_cote_candidat_est_jugee_sans_elle()
    {
        var match = VideoMatcher.Choose(Target(duration: null), [Video("a", "Daft Punk - One More Time", "Daft Punk", 999)]);

        Assert.Equal(ClipState.Found, match.State);
        Assert.Equal("a", match.VideoId);
    }

    [Fact]
    public void Duree_absente_cote_video_n_ecarte_pas()
    {
        var match = VideoMatcher.Choose(Target(), [Video("a", "Daft Punk - One More Time", "Daft Punk", duration: null)]);

        Assert.Equal(ClipState.Found, match.State);
    }

    [Fact]
    public void La_duree_departage_deux_plausibles()
    {
        var match = VideoMatcher.Choose(Target(),
        [
            Video("a", "Daft Punk - One More Time", "Daft Punk", 600, views: 9_000_000),
            Video("b", "Daft Punk - One More Time", "Daft Punk", 325, views: 10),
        ]);

        Assert.Equal(ClipState.Found, match.State);
        Assert.Equal("b", match.VideoId);
    }

    [Fact]
    public void Une_duree_tres_differente_n_ecarte_jamais_seule()
    {
        var match = VideoMatcher.Choose(Target(), [Video("a", "Daft Punk - One More Time", "Daft Punk", 30)]);

        Assert.Equal(ClipState.Found, match.State);
        Assert.Equal("a", match.VideoId);
    }

    [Fact]
    public void Une_version_live_absente_de_la_cible_perd_face_a_l_originale()
    {
        var match = VideoMatcher.Choose(Target(),
        [
            Video("live", "Daft Punk - One More Time (Live)", "Daft Punk", 320, views: 9_000_000),
            Video("orig", "Daft Punk - One More Time", "Daft Punk", 320, views: 10),
        ]);

        Assert.Equal(ClipState.Found, match.State);
        Assert.Equal("orig", match.VideoId);
    }

    [Fact]
    public void Une_version_live_seule_reste_plausible()
    {
        var match = VideoMatcher.Choose(Target(), [Video("live", "Daft Punk - One More Time (Live)", "Daft Punk")]);

        Assert.Equal(ClipState.Found, match.State);
        Assert.Equal("live", match.VideoId);
    }

    [Fact]
    public void Un_marqueur_present_dans_le_titre_cible_ne_penalise_pas()
    {
        var target = Target("Daft Punk", "One More Time - Remix");
        var match = VideoMatcher.Choose(target,
        [
            Video("a", "Daft Punk - One More Time (Remix)", "Daft Punk", 320, views: 1),
            Video("b", "Daft Punk - One More Time", "Daft Punk", 320, views: 5),
        ]);

        Assert.Equal(ClipState.Ambiguous, match.State);
        Assert.Equal("b", match.VideoId);
    }

    [Theory]
    [InlineData("", "")]
    [InlineData("   ", "   ")]
    public void Titres_vides_ou_blancs_ne_levent_pas(string title, string channel)
    {
        var match = VideoMatcher.Choose(Target(), [Video("a", title, channel)]);

        Assert.Equal(ClipState.Missing, match.State);
    }

    [Fact]
    public void Cible_vide_ou_blanche_ne_leve_pas_et_est_manquante()
    {
        var match = VideoMatcher.Choose(Target("  ", " "), [Video("a", "Daft Punk - One More Time", "Daft Punk")]);

        Assert.Equal(ClipState.Missing, match.State);
        Assert.Null(match.VideoId);
    }
}
