using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddPlaylistPoolAdditions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "playlist_pool_additions",
                schema: "playlists",
                columns: table => new
                {
                    creator_id = table.Column<Guid>(type: "uuid", nullable: false),
                    playlist_id = table.Column<long>(type: "bigint", nullable: false),
                    deezer_track_id = table.Column<long>(type: "bigint", nullable: false),
                    source_key = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    artist = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    title = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    display_title = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    cover_url = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: true),
                    added_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_playlist_pool_additions", x => new { x.creator_id, x.playlist_id, x.deezer_track_id });
                    table.ForeignKey(
                        name: "fk_playlist_pool_additions_players_creator_id",
                        column: x => x.creator_id,
                        principalSchema: "players",
                        principalTable: "players",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "playlist_pool_additions",
                schema: "playlists");
        }
    }
}
