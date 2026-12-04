using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class ProposalWithdrawnAndNoAction : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_candidate_proposals_outcome",
                schema: "catalogue",
                table: "candidate_proposals");

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "withdrawn_at",
                schema: "catalogue",
                table: "candidate_proposals",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "ck_candidate_proposals_outcome",
                schema: "catalogue",
                table: "candidate_proposals",
                sql: "outcome IN (0, 1, 2, 3)");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_candidate_proposals_outcome",
                schema: "catalogue",
                table: "candidate_proposals");

            migrationBuilder.DropColumn(
                name: "withdrawn_at",
                schema: "catalogue",
                table: "candidate_proposals");

            migrationBuilder.AddCheckConstraint(
                name: "ck_candidate_proposals_outcome",
                schema: "catalogue",
                table: "candidate_proposals",
                sql: "outcome IN (0, 1, 2)");
        }
    }
}
