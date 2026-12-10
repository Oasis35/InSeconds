using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Catalogue.Domain;
using InSeconds.YouTube;

namespace InSeconds.UnitTests.Catalogue;

public class VideoMatcherTests
{
    private static ClipTarget Target(string artist = "Daft Punk", string title = "One More Time", int? duration = 320)
        => new(1, artist, title, duration);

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
        // La seconde porte la chaîne de l'artiste en plus : elle est mieux notée, sans que les vues y soient pour rien.
        var match = VideoMatcher.Choose(Target(),
        [
            Video("a", "Daft Punk - One More Time", "Une chaine", 322),
            Video("b", "Daft Punk - One More Time (Official Video)", "Daft Punk", 318),
        ]);

        Assert.Equal(ClipState.Ambiguous, match.State);
        Assert.Equal("b", match.VideoId);
    }

    [Fact]
    public void Piege56_LesVuesNeDepartagentJamais()
    {
        var vuesAuPremier = VideoMatcher.Choose(Target(),
        [
            Video("a", "Daft Punk - One More Time", "Daft Punk", views: 5000),
            Video("b", "Daft Punk - One More Time", "Daft Punk", views: 10),
        ]);
        var vuesAuSecond = VideoMatcher.Choose(Target(),
        [
            Video("a", "Daft Punk - One More Time", "Daft Punk", views: 10),
            Video("b", "Daft Punk - One More Time", "Daft Punk", views: 5000),
        ]);

        Assert.Equal("a", vuesAuPremier.VideoId);
        Assert.Equal("a", vuesAuSecond.VideoId);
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
    public void Une_version_live_seule_est_ambigue_avec_son_identifiant_provisoire()
    {
        var match = VideoMatcher.Choose(Target(), [Video("live", "Daft Punk - One More Time (Live)", "Daft Punk")]);

        Assert.Equal(ClipState.Ambiguous, match.State);
        Assert.Equal("live", match.VideoId);
    }

    [Theory]
    [InlineData("Daft Punk - One More Time (Cover)")]
    [InlineData("Daft Punk - One More Time karaoke version")]
    [InlineData("Daft Punk - One More Time (Instrumental)")]
    public void Une_autre_version_seule_est_ambigue(string title)
    {
        var match = VideoMatcher.Choose(Target(), [Video("v", title, "Daft Punk")]);

        Assert.Equal(ClipState.Ambiguous, match.State);
        Assert.Equal("v", match.VideoId);
    }

    [Fact]
    public void Titre_court_seul_est_ambigu_jamais_trouve()
    {
        var match = VideoMatcher.Choose(Target("Air", "You"), [Video("a", "Air - You", "Air")]);

        Assert.Equal(ClipState.Ambiguous, match.State);
        Assert.Equal("a", match.VideoId);
    }

    [Fact]
    public void Titre_court_contenu_dans_un_autre_mot_n_est_pas_plausible()
    {
        var match = VideoMatcher.Choose(Target("Daft Punk", "It"), [Video("a", "Daft Punk - Wait", "Daft Punk"), Video("b", "Daft Punk hit", "Daft Punk")]);

        Assert.Equal(ClipState.Missing, match.State);
    }

    [Fact]
    public void Love_n_est_pas_dans_glove()
    {
        var match = VideoMatcher.Choose(Target("Daft Punk", "Love"), [Video("a", "Daft Punk - Glove", "Daft Punk")]);

        Assert.Equal(ClipState.Missing, match.State);
    }

    [Fact]
    public void Artiste_court_n_est_pas_dans_une_autre_chaine()
    {
        var match = VideoMatcher.Choose(Target("Air", "You"), [Video("a", "Thank You", "FairPlayTV")]);

        Assert.Equal(ClipState.Missing, match.State);
    }

    [Fact]
    public void Le_titre_sur_plusieurs_mots_ne_se_trouve_pas_a_cheval_sur_deux_mots()
    {
        var match = VideoMatcher.Choose(Target(), [Video("a", "Daft Punk - someone more timely", "Daft Punk")]);

        Assert.Equal(ClipState.Missing, match.State);
    }

    [Fact]
    public void L_artiste_ne_peut_pas_etre_trouve_dans_le_titre_du_morceau_lui_meme()
    {
        var target = Target("Queen", "Killer Queen");
        var match = VideoMatcher.Choose(target, [Video("a", "Killer Queen (cover)", "Someone Else")]);

        Assert.Equal(ClipState.Missing, match.State);
    }

    [Fact]
    public void L_artiste_trouve_a_cote_du_titre_qui_le_contient_est_plausible()
    {
        var target = Target("Queen", "Killer Queen");
        var match = VideoMatcher.Choose(target, [Video("a", "Queen - Killer Queen", "Queen Official")]);

        Assert.Equal(ClipState.Found, match.State);
    }

    [Fact]
    public void Chaine_qui_contient_seulement_le_nom_de_l_artiste_ne_vaut_pas_indice()
    {
        var match = VideoMatcher.Choose(Target(), [Video("a", "One More Time", "Daft Punk Fans United")]);

        Assert.Equal(ClipState.Missing, match.State);
    }

    [Fact]
    public void Un_morceau_nomme_Audio_n_est_pas_efface_par_le_bruit()
    {
        var match = VideoMatcher.Choose(Target("Daft Punk", "Audio"), [Video("a", "Daft Punk - Audio", "Daft Punk")]);

        Assert.Equal(ClipState.Found, match.State);
        Assert.Equal("a", match.VideoId);
    }

    [Fact]
    public void Feat_sans_tiret_ne_mange_pas_le_titre()
    {
        var match = VideoMatcher.Choose(Target(), [Video("a", "Daft Punk ft. Someone One More Time", "Daft Punk")]);

        Assert.Equal(ClipState.Found, match.State);
        Assert.Equal("a", match.VideoId);
    }

    [Fact]
    public void Un_marqueur_present_dans_le_titre_cible_ne_penalise_pas()
    {
        var target = Target("Daft Punk", "One More Time - Remix");
        var match = VideoMatcher.Choose(target,
        [
            Video("a", "Daft Punk - One More Time (Remix)", "Daft Punk", 320),
            Video("b", "Daft Punk - One More Time", "Daft Punk", 320),
        ]);

        // Même note (aucune pénalité pour le marqueur voulu) : ambigu, et l'ordre de YouTube départage.
        Assert.Equal(ClipState.Ambiguous, match.State);
        Assert.Equal("a", match.VideoId);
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
