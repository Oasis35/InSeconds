using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class AddTrackReleaseYears : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<short>(
            name: "current_hint_year",
            schema: "playlists",
            table: "play_sessions",
            type: "smallint",
            nullable: true);

        migrationBuilder.CreateTable(
            name: "track_release_years",
            schema: "catalogue",
            columns: table => new
            {
                deezer_track_id = table.Column<long>(type: "bigint", nullable: false),
                isrc = table.Column<string>(type: "character varying(12)", maxLength: 12, nullable: true),
                deezer_year = table.Column<short>(type: "smallint", nullable: true),
                music_brainz_year = table.Column<short>(type: "smallint", nullable: true),
                music_brainz_checked_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_track_release_years", x => x.deezer_track_id);
            });
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "track_release_years",
            schema: "catalogue");

        migrationBuilder.DropColumn(
            name: "current_hint_year",
            schema: "playlists",
            table: "play_sessions");
    }
}
