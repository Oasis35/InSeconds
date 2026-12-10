using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddCandidateDuration : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "duration_seconds",
                schema: "catalogue",
                table: "candidates",
                type: "integer",
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "ck_candidates_duration_seconds",
                schema: "catalogue",
                table: "candidates",
                sql: "duration_seconds IS NULL OR duration_seconds >= 1");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_candidates_duration_seconds",
                schema: "catalogue",
                table: "candidates");

            migrationBuilder.DropColumn(
                name: "duration_seconds",
                schema: "catalogue",
                table: "candidates");
        }
    }
}
