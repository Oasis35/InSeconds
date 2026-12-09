using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class PlaylistCoverAndCreatorIndex : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_playlist_challenges_creator_id",
                schema: "playlists",
                table: "playlist_challenges");

            migrationBuilder.AddColumn<string>(
                name: "playlist_cover_url",
                schema: "playlists",
                table: "playlist_challenges",
                type: "character varying(300)",
                maxLength: 300,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "ix_playlist_challenges_creator_id_playlist_id",
                schema: "playlists",
                table: "playlist_challenges",
                columns: new[] { "creator_id", "playlist_id" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_playlist_challenges_creator_id_playlist_id",
                schema: "playlists",
                table: "playlist_challenges");

            migrationBuilder.DropColumn(
                name: "playlist_cover_url",
                schema: "playlists",
                table: "playlist_challenges");

            migrationBuilder.CreateIndex(
                name: "ix_playlist_challenges_creator_id",
                schema: "playlists",
                table: "playlist_challenges",
                column: "creator_id");
        }
    }
}
