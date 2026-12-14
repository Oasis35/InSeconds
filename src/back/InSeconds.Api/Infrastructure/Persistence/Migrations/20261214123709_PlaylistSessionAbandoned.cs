using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class PlaylistSessionAbandoned : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_play_sessions_status",
                schema: "playlists",
                table: "play_sessions");

            migrationBuilder.AddCheckConstraint(
                name: "ck_play_sessions_status",
                schema: "playlists",
                table: "play_sessions",
                sql: "status IN (0, 1, 2)");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_play_sessions_status",
                schema: "playlists",
                table: "play_sessions");

            migrationBuilder.AddCheckConstraint(
                name: "ck_play_sessions_status",
                schema: "playlists",
                table: "play_sessions",
                sql: "status IN (0, 1)");
        }
    }
}
