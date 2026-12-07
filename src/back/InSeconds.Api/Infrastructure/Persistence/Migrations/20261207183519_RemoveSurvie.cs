using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class RemoveSurvie : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "answers",
                schema: "runs");

            migrationBuilder.DropTable(
                name: "challenge_tracks",
                schema: "runs");

            migrationBuilder.DropTable(
                name: "player_levels",
                schema: "runs");

            migrationBuilder.DropTable(
                name: "ranking_identity",
                schema: "social");

            migrationBuilder.DropTable(
                name: "received_challenges",
                schema: "runs");

            migrationBuilder.DropTable(
                name: "records",
                schema: "runs");

            migrationBuilder.DropTable(
                name: "sessions",
                schema: "runs");

            migrationBuilder.DropTable(
                name: "challenges",
                schema: "runs");

            migrationBuilder.DropColumn(
                name: "guest_pseudo",
                schema: "players",
                table: "players");

            migrationBuilder.DropSequence(
                name: "challenges_hilo",
                schema: "runs");

            migrationBuilder.DropSequence(
                name: "sessions_hilo",
                schema: "runs");

            // Le schéma est vide : plus rien du mode Survie en base, réglages compris (infra.settings, clés « Runs: »).
            migrationBuilder.Sql("DROP SCHEMA IF EXISTS runs;");
            migrationBuilder.Sql("DELETE FROM infra.settings WHERE key LIKE 'Runs:%';");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.EnsureSchema(
                name: "runs");

            migrationBuilder.CreateSequence(
                name: "challenges_hilo",
                schema: "runs",
                incrementBy: 10);

            migrationBuilder.CreateSequence(
                name: "sessions_hilo",
                schema: "runs",
                incrementBy: 10);

            migrationBuilder.AddColumn<string>(
                name: "guest_pseudo",
                schema: "players",
                table: "players",
                type: "character varying(20)",
                maxLength: 20,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "challenges",
                schema: "runs",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false),
                    code = table.Column<string>(type: "char(6)", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    created_by = table.Column<Guid>(type: "uuid", nullable: true),
                    rules = table.Column<string>(type: "jsonb", nullable: false),
                    seed = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_challenges1", x => x.id);
                    table.ForeignKey(
                        name: "fk_challenges_players_created_by",
                        column: x => x.created_by,
                        principalSchema: "players",
                        principalTable: "players",
                        principalColumn: "id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateTable(
                name: "player_levels",
                schema: "runs",
                columns: table => new
                {
                    player_id = table.Column<Guid>(type: "uuid", nullable: false),
                    last_delta = table.Column<int>(type: "integer", nullable: false),
                    last_session_id = table.Column<int>(type: "integer", nullable: true),
                    points = table.Column<int>(type: "integer", nullable: false),
                    runs_played = table.Column<int>(type: "integer", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_player_levels", x => x.player_id);
                    table.ForeignKey(
                        name: "fk_player_levels_players_player_id",
                        column: x => x.player_id,
                        principalSchema: "players",
                        principalTable: "players",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "ranking_identity",
                schema: "social",
                columns: table => new
                {
                    player_id = table.Column<Guid>(type: "uuid", nullable: false),
                    alias = table.Column<string>(type: "citext", maxLength: 40, nullable: false),
                    chosen_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_ranking_identity", x => x.player_id);
                    table.ForeignKey(
                        name: "fk_ranking_identity_players_player_id",
                        column: x => x.player_id,
                        principalSchema: "players",
                        principalTable: "players",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "challenge_tracks",
                schema: "runs",
                columns: table => new
                {
                    challenge_id = table.Column<int>(type: "integer", nullable: false),
                    position = table.Column<short>(type: "smallint", nullable: false),
                    round = table.Column<short>(type: "smallint", nullable: false),
                    track_id = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_challenge_tracks1", x => new { x.challenge_id, x.position });
                    table.ForeignKey(
                        name: "fk_challenge_tracks_challenges_challenge_id",
                        column: x => x.challenge_id,
                        principalSchema: "runs",
                        principalTable: "challenges",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_challenge_tracks_tracks_track_id",
                        column: x => x.track_id,
                        principalSchema: "catalogue",
                        principalTable: "tracks",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "received_challenges",
                schema: "runs",
                columns: table => new
                {
                    player_id = table.Column<Guid>(type: "uuid", nullable: false),
                    challenge_id = table.Column<int>(type: "integer", nullable: false),
                    dismissed_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    received_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_received_challenges", x => new { x.player_id, x.challenge_id });
                    table.ForeignKey(
                        name: "fk_received_challenges_challenges_challenge_id",
                        column: x => x.challenge_id,
                        principalSchema: "runs",
                        principalTable: "challenges",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_received_challenges_players_player_id",
                        column: x => x.player_id,
                        principalSchema: "players",
                        principalTable: "players",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "sessions",
                schema: "runs",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false),
                    challenge_id = table.Column<int>(type: "integer", nullable: false),
                    current_clock_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    current_listened_seconds = table.Column<decimal>(type: "numeric(4,2)", precision: 4, scale: 2, nullable: true),
                    current_position = table.Column<short>(type: "smallint", nullable: true),
                    current_served_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    ended_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    player_id = table.Column<Guid>(type: "uuid", nullable: false),
                    rounds_passed = table.Column<short>(type: "smallint", nullable: false),
                    started_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    status = table.Column<short>(type: "smallint", nullable: false),
                    total_score = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_sessions1", x => x.id);
                    table.CheckConstraint("ck_sessions_status", "status IN (0, 1, 2, 3)");
                    table.ForeignKey(
                        name: "fk_sessions_challenges_challenge_id",
                        column: x => x.challenge_id,
                        principalSchema: "runs",
                        principalTable: "challenges",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "fk_sessions_players_player_id",
                        column: x => x.player_id,
                        principalSchema: "players",
                        principalTable: "players",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "answers",
                schema: "runs",
                columns: table => new
                {
                    session_id = table.Column<int>(type: "integer", nullable: false),
                    position = table.Column<short>(type: "smallint", nullable: false),
                    answered_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    artist_correct = table.Column<bool>(type: "boolean", nullable: false),
                    neutralized = table.Column<bool>(type: "boolean", nullable: false),
                    points = table.Column<int>(type: "integer", nullable: false),
                    title_correct = table.Column<bool>(type: "boolean", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_answers1", x => new { x.session_id, x.position });
                    table.ForeignKey(
                        name: "fk_answers_sessions_session_id",
                        column: x => x.session_id,
                        principalSchema: "runs",
                        principalTable: "sessions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "records",
                schema: "runs",
                columns: table => new
                {
                    player_id = table.Column<Guid>(type: "uuid", nullable: false),
                    achieved_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    best_rounds_passed = table.Column<short>(type: "smallint", nullable: false),
                    best_score = table.Column<int>(type: "integer", nullable: false),
                    session_id = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_records", x => x.player_id);
                    table.ForeignKey(
                        name: "fk_records_players_player_id",
                        column: x => x.player_id,
                        principalSchema: "players",
                        principalTable: "players",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "fk_records_run_session_session_id",
                        column: x => x.session_id,
                        principalSchema: "runs",
                        principalTable: "sessions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "ix_challenge_tracks_challenge_id_track_id1",
                schema: "runs",
                table: "challenge_tracks",
                columns: new[] { "challenge_id", "track_id" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_challenge_tracks_track_id1",
                schema: "runs",
                table: "challenge_tracks",
                column: "track_id");

            migrationBuilder.CreateIndex(
                name: "ix_challenges_code",
                schema: "runs",
                table: "challenges",
                column: "code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_challenges_created_by",
                schema: "runs",
                table: "challenges",
                column: "created_by");

            migrationBuilder.CreateIndex(
                name: "ix_ranking_identity_alias",
                schema: "social",
                table: "ranking_identity",
                column: "alias",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_received_challenges_challenge_id",
                schema: "runs",
                table: "received_challenges",
                column: "challenge_id");

            migrationBuilder.CreateIndex(
                name: "ix_records_session_id",
                schema: "runs",
                table: "records",
                column: "session_id");

            migrationBuilder.CreateIndex(
                name: "ix_sessions_challenge_player",
                schema: "runs",
                table: "sessions",
                columns: new[] { "challenge_id", "player_id" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_sessions_player_id_status",
                schema: "runs",
                table: "sessions",
                columns: new[] { "player_id", "status" });
        }
    }
}
