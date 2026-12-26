using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class _20261226202253_LiveTrackVotes : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.EnsureSchema(
            name: "live");

        migrationBuilder.CreateTable(
            name: "track_votes",
            schema: "live",
            columns: table => new
            {
                track_id = table.Column<int>(type: "integer", nullable: false),
                more = table.Column<int>(type: "integer", nullable: false),
                less = table.Column<int>(type: "integer", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_track_votes", x => x.track_id);
                table.ForeignKey(
                    name: "fk_track_votes_tracks_track_id",
                    column: x => x.track_id,
                    principalSchema: "catalogue",
                    principalTable: "tracks",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Cascade);
            });
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "track_votes",
            schema: "live");
    }
}
