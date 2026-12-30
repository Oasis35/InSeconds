using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class _20261230062756_KeepFirstAnswer : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<decimal>(
            name: "current_failed_seconds",
            schema: "daily",
            table: "sessions",
            type: "numeric(4,2)",
            precision: 4,
            scale: 2,
            nullable: true);

        migrationBuilder.AddColumn<decimal>(
            name: "current_failed_seconds",
            schema: "playlists",
            table: "play_sessions",
            type: "numeric(4,2)",
            precision: 4,
            scale: 2,
            nullable: true);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(
            name: "current_failed_seconds",
            schema: "daily",
            table: "sessions");

        migrationBuilder.DropColumn(
            name: "current_failed_seconds",
            schema: "playlists",
            table: "play_sessions");
    }
}
