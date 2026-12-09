using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class PlaylistsPlaySessions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateSequence(
                name: "play_sessions_hilo",
                schema: "playlists",
                incrementBy: 10);

            migrationBuilder.CreateTable(
                name: "play_sessions",
                schema: "playlists",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false),
                    player_id = table.Column<Guid>(type: "uuid", nullable: false),
                    challenge_id = table.Column<int>(type: "integer", nullable: false),
                    status = table.Column<short>(type: "smallint", nullable: false),
                    started_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    ended_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    total_score = table.Column<int>(type: "integer", nullable: false),
                    total_listened_seconds = table.Column<decimal>(type: "numeric(6,2)", precision: 6, scale: 2, nullable: false),
                    current_position = table.Column<short>(type: "smallint", nullable: true),
                    current_listened_seconds = table.Column<decimal>(type: "numeric(4,2)", precision: 4, scale: 2, nullable: true),
                    current_failed_attempts = table.Column<short>(type: "smallint", nullable: false, defaultValue: (short)0),
                    current_artist_found = table.Column<bool>(type: "boolean", nullable: false, defaultValue: false),
                    current_title_found = table.Column<bool>(type: "boolean", nullable: false, defaultValue: false),
                    current_hint_level = table.Column<short>(type: "smallint", nullable: false, defaultValue: (short)0)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_play_sessions", x => x.id);
                    table.CheckConstraint("ck_play_sessions_status", "status IN (0, 1)");
                    table.ForeignKey(
                        name: "fk_play_sessions_players_player_id",
                        column: x => x.player_id,
                        principalSchema: "players",
                        principalTable: "players",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "fk_play_sessions_playlist_challenges_challenge_id",
                        column: x => x.challenge_id,
                        principalSchema: "playlists",
                        principalTable: "playlist_challenges",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "play_answers",
                schema: "playlists",
                columns: table => new
                {
                    session_id = table.Column<int>(type: "integer", nullable: false),
                    position = table.Column<short>(type: "smallint", nullable: false),
                    listened_seconds = table.Column<decimal>(type: "numeric(4,2)", precision: 4, scale: 2, nullable: false),
                    artist_correct = table.Column<bool>(type: "boolean", nullable: false),
                    title_correct = table.Column<bool>(type: "boolean", nullable: false),
                    score = table.Column<int>(type: "integer", nullable: false),
                    hint_level = table.Column<short>(type: "smallint", nullable: false, defaultValue: (short)0),
                    answered_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_play_answers", x => new { x.session_id, x.position });
                    table.ForeignKey(
                        name: "fk_play_answers_play_sessions_session_id",
                        column: x => x.session_id,
                        principalSchema: "playlists",
                        principalTable: "play_sessions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "ix_play_sessions_challenge_id",
                schema: "playlists",
                table: "play_sessions",
                column: "challenge_id");

            migrationBuilder.CreateIndex(
                name: "ix_play_sessions_player_challenge",
                schema: "playlists",
                table: "play_sessions",
                columns: new[] { "player_id", "challenge_id" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "play_answers",
                schema: "playlists");

            migrationBuilder.DropTable(
                name: "play_sessions",
                schema: "playlists");

            migrationBuilder.DropSequence(
                name: "play_sessions_hilo",
                schema: "playlists");
        }
    }
}
