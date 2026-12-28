using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class _20261227180155_ModeDayStats : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "day_stats",
            schema: "live",
            columns: table => new
            {
                date = table.Column<DateOnly>(type: "date", nullable: false),
                players = table.Column<int>(type: "integer", nullable: false),
                trips = table.Column<int>(type: "integer", nullable: false),
                answers = table.Column<int>(type: "integer", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_day_stats", x => x.date);
            });

        migrationBuilder.CreateTable(
            name: "day_stats",
            schema: "playlists",
            columns: table => new
            {
                date = table.Column<DateOnly>(type: "date", nullable: false),
                challenges_created = table.Column<int>(type: "integer", nullable: false),
                sessions_started = table.Column<int>(type: "integer", nullable: false),
                sessions_finished = table.Column<int>(type: "integer", nullable: false),
                players = table.Column<int>(type: "integer", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_day_stats", x => x.date);
            });
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "day_stats",
            schema: "live");

        migrationBuilder.DropTable(
            name: "day_stats",
            schema: "playlists");
    }
}
