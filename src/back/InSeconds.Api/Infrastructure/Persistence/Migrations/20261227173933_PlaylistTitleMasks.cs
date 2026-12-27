using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class _20261227173933_PlaylistTitleMasks : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "title_masks",
            schema: "playlists",
            columns: table => new
            {
                playlist_id = table.Column<long>(type: "bigint", nullable: false),
                masked_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_title_masks", x => x.playlist_id);
            });
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "title_masks",
            schema: "playlists");
    }
}
