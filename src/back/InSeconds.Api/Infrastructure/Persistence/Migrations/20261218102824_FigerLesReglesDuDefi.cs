using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class FigerLesReglesDuDefi : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<decimal[]>(
                name: "hint_unlock_seconds",
                schema: "daily",
                table: "challenges",
                type: "numeric(4,2)[]",
                nullable: true);

            migrationBuilder.AddColumn<short>(
                name: "hints_per_challenge",
                schema: "daily",
                table: "challenges",
                type: "smallint",
                nullable: true);

            migrationBuilder.AddColumn<short>(
                name: "retry_score_percent",
                schema: "daily",
                table: "challenges",
                type: "smallint",
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "ck_challenges_hint_unlock_seconds",
                schema: "daily",
                table: "challenges",
                sql: "hint_unlock_seconds IS NULL OR cardinality(hint_unlock_seconds) BETWEEN 1 AND 4");

            migrationBuilder.AddCheckConstraint(
                name: "ck_challenges_hints_per_challenge",
                schema: "daily",
                table: "challenges",
                sql: "hints_per_challenge IS NULL OR hints_per_challenge BETWEEN 0 AND 5");

            migrationBuilder.AddCheckConstraint(
                name: "ck_challenges_retry_score_percent",
                schema: "daily",
                table: "challenges",
                sql: "retry_score_percent IS NULL OR retry_score_percent BETWEEN 0 AND 100");

            migrationBuilder.AddCheckConstraint(
                name: "ck_challenges_rules_together",
                schema: "daily",
                table: "challenges",
                sql: "(retry_score_percent IS NULL) = (hints_per_challenge IS NULL) AND (retry_score_percent IS NULL) = (hint_unlock_seconds IS NULL)");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_challenges_hint_unlock_seconds",
                schema: "daily",
                table: "challenges");

            migrationBuilder.DropCheckConstraint(
                name: "ck_challenges_hints_per_challenge",
                schema: "daily",
                table: "challenges");

            migrationBuilder.DropCheckConstraint(
                name: "ck_challenges_retry_score_percent",
                schema: "daily",
                table: "challenges");

            migrationBuilder.DropCheckConstraint(
                name: "ck_challenges_rules_together",
                schema: "daily",
                table: "challenges");

            migrationBuilder.DropColumn(
                name: "hint_unlock_seconds",
                schema: "daily",
                table: "challenges");

            migrationBuilder.DropColumn(
                name: "hints_per_challenge",
                schema: "daily",
                table: "challenges");

            migrationBuilder.DropColumn(
                name: "retry_score_percent",
                schema: "daily",
                table: "challenges");
        }
    }
}
