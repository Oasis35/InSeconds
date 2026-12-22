using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class RefreshJournalSearchKinds : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_refresh_run_changes_kind",
                schema: "playlists",
                table: "refresh_run_changes");

            migrationBuilder.AddColumn<string>(
                name: "replacement_artist",
                schema: "playlists",
                table: "refresh_run_changes",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "replacement_title",
                schema: "playlists",
                table: "refresh_run_changes",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "ck_refresh_run_changes_kind",
                schema: "playlists",
                table: "refresh_run_changes",
                sql: "kind IN (0, 1, 2, 3, 4, 5)");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_refresh_run_changes_kind",
                schema: "playlists",
                table: "refresh_run_changes");

            migrationBuilder.DropColumn(
                name: "replacement_artist",
                schema: "playlists",
                table: "refresh_run_changes");

            migrationBuilder.DropColumn(
                name: "replacement_title",
                schema: "playlists",
                table: "refresh_run_changes");

            migrationBuilder.AddCheckConstraint(
                name: "ck_refresh_run_changes_kind",
                schema: "playlists",
                table: "refresh_run_changes",
                sql: "kind IN (0, 1, 2, 3)");
        }
    }
}
