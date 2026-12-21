using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class PlaylistsPoolPreviewState : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "playable_tracks",
                schema: "playlists",
                table: "playlist_sources",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "silent_tracks",
                schema: "playlists",
                table: "playlist_sources",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "preview_checked_at",
                schema: "playlists",
                table: "playlist_pool_additions",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<short>(
                name: "preview_state",
                schema: "playlists",
                table: "playlist_pool_additions",
                type: "smallint",
                nullable: false,
                defaultValue: (short)0);

            migrationBuilder.AddCheckConstraint(
                name: "ck_playlist_pool_additions_preview_state",
                schema: "playlists",
                table: "playlist_pool_additions",
                sql: "preview_state IN (0, 1, 2)");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_playlist_pool_additions_preview_state",
                schema: "playlists",
                table: "playlist_pool_additions");

            migrationBuilder.DropColumn(
                name: "playable_tracks",
                schema: "playlists",
                table: "playlist_sources");

            migrationBuilder.DropColumn(
                name: "silent_tracks",
                schema: "playlists",
                table: "playlist_sources");

            migrationBuilder.DropColumn(
                name: "preview_checked_at",
                schema: "playlists",
                table: "playlist_pool_additions");

            migrationBuilder.DropColumn(
                name: "preview_state",
                schema: "playlists",
                table: "playlist_pool_additions");
        }
    }
}
