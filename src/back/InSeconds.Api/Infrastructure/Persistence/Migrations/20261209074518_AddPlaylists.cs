using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddPlaylists : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.EnsureSchema(
                name: "playlists");

            migrationBuilder.CreateSequence(
                name: "playlist_challenges_hilo",
                schema: "playlists",
                incrementBy: 10);

            migrationBuilder.CreateTable(
                name: "playlist_challenges",
                schema: "playlists",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false),
                    code = table.Column<string>(type: "char(8)", nullable: false),
                    creator_id = table.Column<Guid>(type: "uuid", nullable: false),
                    playlist_id = table.Column<long>(type: "bigint", nullable: false),
                    playlist_title = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    seed = table.Column<int>(type: "integer", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    last_played_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_playlist_challenges", x => x.id);
                    table.ForeignKey(
                        name: "fk_playlist_challenges_players_creator_id",
                        column: x => x.creator_id,
                        principalSchema: "players",
                        principalTable: "players",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "playlist_challenge_tracks",
                schema: "playlists",
                columns: table => new
                {
                    challenge_id = table.Column<int>(type: "integer", nullable: false),
                    position = table.Column<int>(type: "integer", nullable: false),
                    deezer_track_id = table.Column<long>(type: "bigint", nullable: false),
                    artist = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    title = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    display_title = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    cover_url = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_playlist_challenge_tracks", x => new { x.challenge_id, x.position });
                    table.ForeignKey(
                        name: "fk_playlist_challenge_tracks_playlist_challenges_challenge_id",
                        column: x => x.challenge_id,
                        principalSchema: "playlists",
                        principalTable: "playlist_challenges",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "ix_playlist_challenges_code",
                schema: "playlists",
                table: "playlist_challenges",
                column: "code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_playlist_challenges_creator_id",
                schema: "playlists",
                table: "playlist_challenges",
                column: "creator_id");

            migrationBuilder.CreateIndex(
                name: "ix_playlist_challenges_last_played_at",
                schema: "playlists",
                table: "playlist_challenges",
                column: "last_played_at");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "playlist_challenge_tracks",
                schema: "playlists");

            migrationBuilder.DropTable(
                name: "playlist_challenges",
                schema: "playlists");

            migrationBuilder.DropSequence(
                name: "playlist_challenges_hilo",
                schema: "playlists");
        }
    }
}
