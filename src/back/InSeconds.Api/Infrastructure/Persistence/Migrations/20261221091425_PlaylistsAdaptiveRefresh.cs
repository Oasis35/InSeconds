using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class PlaylistsAdaptiveRefresh : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "next_check_at",
                schema: "playlists",
                table: "playlist_sources",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "unchanged_streak",
                schema: "playlists",
                table: "playlist_sources",
                type: "integer",
                nullable: false,
                defaultValue: 0);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "next_check_at",
                schema: "playlists",
                table: "playlist_sources");

            migrationBuilder.DropColumn(
                name: "unchanged_streak",
                schema: "playlists",
                table: "playlist_sources");
        }
    }
}
