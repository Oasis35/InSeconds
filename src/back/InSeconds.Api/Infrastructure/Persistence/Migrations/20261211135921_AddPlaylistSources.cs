using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddPlaylistSources : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "playlist_sources",
                schema: "playlists",
                columns: table => new
                {
                    playlist_id = table.Column<long>(type: "bigint", nullable: false),
                    announced_tracks = table.Column<int>(type: "integer", nullable: true),
                    checked_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "'epoch'::timestamptz"),
                    gone = table.Column<bool>(type: "boolean", nullable: false, defaultValue: false),
                    refresh_claimed_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_playlist_sources", x => x.playlist_id);
                });

            migrationBuilder.CreateIndex(
                name: "ix_playlist_sources_checked_at",
                schema: "playlists",
                table: "playlist_sources",
                column: "checked_at");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "playlist_sources",
                schema: "playlists");
        }
    }
}
