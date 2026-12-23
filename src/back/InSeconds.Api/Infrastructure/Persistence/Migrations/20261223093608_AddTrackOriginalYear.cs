using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class AddTrackOriginalYear : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(
            name: "isrc",
            schema: "catalogue",
            table: "tracks",
            type: "character varying(12)",
            maxLength: 12,
            nullable: true);

        migrationBuilder.AddColumn<DateTimeOffset>(
            name: "music_brainz_checked_at",
            schema: "catalogue",
            table: "tracks",
            type: "timestamp with time zone",
            nullable: true);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(
            name: "isrc",
            schema: "catalogue",
            table: "tracks");

        migrationBuilder.DropColumn(
            name: "music_brainz_checked_at",
            schema: "catalogue",
            table: "tracks");
    }
}
