using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class SubstitutionReviewDecision : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "decided_at",
                schema: "catalogue",
                table: "deezer_substitutions",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<short>(
                name: "decision",
                schema: "catalogue",
                table: "deezer_substitutions",
                type: "smallint",
                nullable: false,
                defaultValue: (short)0);

            migrationBuilder.AddColumn<short>(
                name: "found_by",
                schema: "catalogue",
                table: "deezer_substitutions",
                type: "smallint",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "match_reasons",
                schema: "catalogue",
                table: "deezer_substitutions",
                type: "character varying(120)",
                maxLength: 120,
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "ck_deezer_substitutions_decision",
                schema: "catalogue",
                table: "deezer_substitutions",
                sql: "decision IN (0, 1, 2)");

            migrationBuilder.AddCheckConstraint(
                name: "ck_deezer_substitutions_found_by",
                schema: "catalogue",
                table: "deezer_substitutions",
                sql: "found_by IS NULL OR found_by IN (1, 2, 3)");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_deezer_substitutions_decision",
                schema: "catalogue",
                table: "deezer_substitutions");

            migrationBuilder.DropCheckConstraint(
                name: "ck_deezer_substitutions_found_by",
                schema: "catalogue",
                table: "deezer_substitutions");

            migrationBuilder.DropColumn(
                name: "decided_at",
                schema: "catalogue",
                table: "deezer_substitutions");

            migrationBuilder.DropColumn(
                name: "decision",
                schema: "catalogue",
                table: "deezer_substitutions");

            migrationBuilder.DropColumn(
                name: "found_by",
                schema: "catalogue",
                table: "deezer_substitutions");

            migrationBuilder.DropColumn(
                name: "match_reasons",
                schema: "catalogue",
                table: "deezer_substitutions");
        }
    }
}
