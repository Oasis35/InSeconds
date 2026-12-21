using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class PlaylistsChallengeTrackSubstitution : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "substituted_from_track_id",
                schema: "playlists",
                table: "playlist_challenge_tracks",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<short>(
                name: "substitution",
                schema: "playlists",
                table: "playlist_challenge_tracks",
                type: "smallint",
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "ck_playlist_challenge_tracks_substituted_from",
                schema: "playlists",
                table: "playlist_challenge_tracks",
                sql: "(substitution IS NULL) = (substituted_from_track_id IS NULL)");

            migrationBuilder.AddCheckConstraint(
                name: "ck_playlist_challenge_tracks_substitution",
                schema: "playlists",
                table: "playlist_challenge_tracks",
                sql: "substitution IN (1, 2)");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_playlist_challenge_tracks_substituted_from",
                schema: "playlists",
                table: "playlist_challenge_tracks");

            migrationBuilder.DropCheckConstraint(
                name: "ck_playlist_challenge_tracks_substitution",
                schema: "playlists",
                table: "playlist_challenge_tracks");

            migrationBuilder.DropColumn(
                name: "substituted_from_track_id",
                schema: "playlists",
                table: "playlist_challenge_tracks");

            migrationBuilder.DropColumn(
                name: "substitution",
                schema: "playlists",
                table: "playlist_challenge_tracks");
        }
    }
}
