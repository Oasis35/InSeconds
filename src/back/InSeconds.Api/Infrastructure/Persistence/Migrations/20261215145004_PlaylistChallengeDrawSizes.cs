using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class PlaylistChallengeDrawSizes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "announced_tracks",
                schema: "playlists",
                table: "playlist_challenges",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "playable_tracks",
                schema: "playlists",
                table: "playlist_challenges",
                type: "integer",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "announced_tracks",
                schema: "playlists",
                table: "playlist_challenges");

            migrationBuilder.DropColumn(
                name: "playable_tracks",
                schema: "playlists",
                table: "playlist_challenges");
        }
    }
}
