using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class PlaylistsPurgeAll : Migration
    {
        /// <summary>
        /// Vide d'un coup toutes les données du mode playlist (défis, morceaux figés, parties et réponses, défis de groupe, sources, morceaux ajoutés à la main, journal des
        /// vérifications) et les remplacements d'extraits (<c>catalogue.deezer_substitutions</c>, refusés compris), compteurs d'identifiants remis à zéro : le mode repart
        /// comme neuf. Irréversible, voulu par Clément.
        /// </summary>
        public const string PurgeSql = """
            TRUNCATE TABLE
                playlists.play_answers,
                playlists.play_sessions,
                playlists.group_challenges,
                playlists.playlist_challenge_tracks,
                playlists.playlist_challenges,
                playlists.playlist_pool_additions,
                playlists.playlist_sources,
                playlists.refresh_run_changes,
                playlists.refresh_runs,
                catalogue.deezer_substitutions
            RESTART IDENTITY CASCADE;
            """;

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder) =>
            migrationBuilder.Sql(PurgeSql);

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Les données effacées ne reviennent pas : pas de retour arrière.
        }
    }
}
