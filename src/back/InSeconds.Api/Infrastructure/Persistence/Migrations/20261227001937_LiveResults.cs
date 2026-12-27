using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class _20261227001937_LiveResults : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "answers",
            schema: "live",
            columns: table => new
            {
                id = table.Column<long>(type: "bigint", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                player_id = table.Column<Guid>(type: "uuid", nullable: false),
                trip_id = table.Column<Guid>(type: "uuid", nullable: false),
                track_id = table.Column<int>(type: "integer", nullable: true),
                artist_correct = table.Column<bool>(type: "boolean", nullable: false),
                title_correct = table.Column<bool>(type: "boolean", nullable: false),
                score = table.Column<int>(type: "integer", nullable: false),
                listened_seconds = table.Column<decimal>(type: "numeric(4,2)", precision: 4, scale: 2, nullable: false),
                answered = table.Column<bool>(type: "boolean", nullable: false),
                played_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_answers", x => x.id);
                table.ForeignKey(
                    name: "fk_answers_players_player_id",
                    column: x => x.player_id,
                    principalSchema: "players",
                    principalTable: "players",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Cascade);
                table.ForeignKey(
                    name: "fk_answers_tracks_track_id",
                    column: x => x.track_id,
                    principalSchema: "catalogue",
                    principalTable: "tracks",
                    principalColumn: "id",
                    onDelete: ReferentialAction.SetNull);
            });

        migrationBuilder.CreateTable(
            name: "records",
            schema: "live",
            columns: table => new
            {
                player_id = table.Column<Guid>(type: "uuid", nullable: false),
                score = table.Column<int>(type: "integer", nullable: false),
                set_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_records", x => x.player_id);
                table.ForeignKey(
                    name: "fk_records_players_player_id",
                    column: x => x.player_id,
                    principalSchema: "players",
                    principalTable: "players",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateTable(
            name: "track_tallies",
            schema: "live",
            columns: table => new
            {
                track_id = table.Column<int>(type: "integer", nullable: false),
                answers = table.Column<int>(type: "integer", nullable: false),
                found = table.Column<int>(type: "integer", nullable: false),
                listened_seconds = table.Column<decimal>(type: "numeric(12,2)", precision: 12, scale: 2, nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_track_tallies", x => x.track_id);
                table.ForeignKey(
                    name: "fk_track_tallies_tracks_track_id",
                    column: x => x.track_id,
                    principalSchema: "catalogue",
                    principalTable: "tracks",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateIndex(
            name: "ix_answers_played_at",
            schema: "live",
            table: "answers",
            column: "played_at");

        migrationBuilder.CreateIndex(
            name: "ix_answers_player_id_played_at",
            schema: "live",
            table: "answers",
            columns: new[] { "player_id", "played_at" });

        migrationBuilder.CreateIndex(
            name: "ix_answers_track_id",
            schema: "live",
            table: "answers",
            column: "track_id");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "answers",
            schema: "live");

        migrationBuilder.DropTable(
            name: "records",
            schema: "live");

        migrationBuilder.DropTable(
            name: "track_tallies",
            schema: "live");
    }
}
