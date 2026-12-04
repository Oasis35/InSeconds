using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class CandidateProposals : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateSequence(
                name: "candidate_proposals_hilo",
                schema: "catalogue",
                incrementBy: 10);

            migrationBuilder.CreateTable(
                name: "candidate_proposals",
                schema: "catalogue",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false),
                    player_id = table.Column<Guid>(type: "uuid", nullable: false),
                    deezer_track_id = table.Column<long>(type: "bigint", nullable: false),
                    artist = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                    title = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                    proposed_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    candidate_id = table.Column<int>(type: "integer", nullable: true),
                    outcome = table.Column<short>(type: "smallint", nullable: false),
                    decided_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_candidate_proposals", x => x.id);
                    table.CheckConstraint("ck_candidate_proposals_outcome", "outcome IN (0, 1, 2)");
                    table.ForeignKey(
                        name: "fk_candidate_proposals_players_player_id",
                        column: x => x.player_id,
                        principalSchema: "players",
                        principalTable: "players",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "ix_candidate_proposals_player_track",
                schema: "catalogue",
                table: "candidate_proposals",
                columns: new[] { "player_id", "deezer_track_id" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "candidate_proposals",
                schema: "catalogue");

            migrationBuilder.DropSequence(
                name: "candidate_proposals_hilo",
                schema: "catalogue");
        }
    }
}
