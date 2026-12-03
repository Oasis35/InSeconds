using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class CandidateVotes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateSequence(
                name: "candidate_vote_history_hilo",
                schema: "catalogue",
                incrementBy: 10);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "vote_opened_at",
                schema: "catalogue",
                table: "candidates",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "candidate_vote_history",
                schema: "catalogue",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false),
                    player_id = table.Column<Guid>(type: "uuid", nullable: false),
                    deezer_track_id = table.Column<long>(type: "bigint", nullable: false),
                    artist = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                    title = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                    choice = table.Column<short>(type: "smallint", nullable: false),
                    voted_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    outcome = table.Column<short>(type: "smallint", nullable: false),
                    decided_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_candidate_vote_history", x => x.id);
                    table.CheckConstraint("ck_candidate_vote_history_choice", "choice IN (0, 1, 2)");
                    table.CheckConstraint("ck_candidate_vote_history_outcome", "outcome IN (0, 1, 2)");
                    table.ForeignKey(
                        name: "fk_candidate_vote_history_players_player_id",
                        column: x => x.player_id,
                        principalSchema: "players",
                        principalTable: "players",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "candidate_votes",
                schema: "catalogue",
                columns: table => new
                {
                    candidate_id = table.Column<int>(type: "integer", nullable: false),
                    player_id = table.Column<Guid>(type: "uuid", nullable: false),
                    choice = table.Column<short>(type: "smallint", nullable: false),
                    voted_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_candidate_votes", x => new { x.candidate_id, x.player_id });
                    table.CheckConstraint("ck_candidate_votes_choice", "choice IN (0, 1, 2)");
                    table.ForeignKey(
                        name: "fk_candidate_votes_candidates_candidate_id",
                        column: x => x.candidate_id,
                        principalSchema: "catalogue",
                        principalTable: "candidates",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_candidate_votes_players_player_id",
                        column: x => x.player_id,
                        principalSchema: "players",
                        principalTable: "players",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "ix_candidate_vote_history_deezer_track_id",
                schema: "catalogue",
                table: "candidate_vote_history",
                column: "deezer_track_id");

            migrationBuilder.CreateIndex(
                name: "ix_candidate_vote_history_player_track",
                schema: "catalogue",
                table: "candidate_vote_history",
                columns: new[] { "player_id", "deezer_track_id" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_candidate_votes_player_id",
                schema: "catalogue",
                table: "candidate_votes",
                column: "player_id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "candidate_vote_history",
                schema: "catalogue");

            migrationBuilder.DropTable(
                name: "candidate_votes",
                schema: "catalogue");

            migrationBuilder.DropColumn(
                name: "vote_opened_at",
                schema: "catalogue",
                table: "candidates");

            migrationBuilder.DropSequence(
                name: "candidate_vote_history_hilo",
                schema: "catalogue");
        }
    }
}
