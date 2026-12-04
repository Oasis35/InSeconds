using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddCandidateIndicators : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "artist_fans",
                schema: "catalogue",
                table: "candidates",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "artist_id",
                schema: "catalogue",
                table: "candidates",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "playlist_count",
                schema: "catalogue",
                table: "candidates",
                type: "integer",
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "ck_candidates_artist_fans",
                schema: "catalogue",
                table: "candidates",
                sql: "artist_fans IS NULL OR artist_fans >= 0");

            migrationBuilder.AddCheckConstraint(
                name: "ck_candidates_playlist_count",
                schema: "catalogue",
                table: "candidates",
                sql: "playlist_count IS NULL OR playlist_count >= 1");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_candidates_artist_fans",
                schema: "catalogue",
                table: "candidates");

            migrationBuilder.DropCheckConstraint(
                name: "ck_candidates_playlist_count",
                schema: "catalogue",
                table: "candidates");

            migrationBuilder.DropColumn(
                name: "artist_fans",
                schema: "catalogue",
                table: "candidates");

            migrationBuilder.DropColumn(
                name: "artist_id",
                schema: "catalogue",
                table: "candidates");

            migrationBuilder.DropColumn(
                name: "playlist_count",
                schema: "catalogue",
                table: "candidates");
        }
    }
}
