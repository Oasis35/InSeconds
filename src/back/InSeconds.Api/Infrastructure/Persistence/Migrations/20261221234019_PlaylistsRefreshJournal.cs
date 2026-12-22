using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class PlaylistsRefreshJournal : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "refresh_runs",
                schema: "playlists",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    playlist_id = table.Column<long>(type: "bigint", nullable: false),
                    scope = table.Column<short>(type: "smallint", nullable: false),
                    at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    forced = table.Column<bool>(type: "boolean", nullable: false),
                    gone = table.Column<bool>(type: "boolean", nullable: false),
                    announced_before = table.Column<int>(type: "integer", nullable: true),
                    announced_after = table.Column<int>(type: "integer", nullable: true),
                    playable_before = table.Column<int>(type: "integer", nullable: true),
                    playable_after = table.Column<int>(type: "integer", nullable: true),
                    silent_before = table.Column<int>(type: "integer", nullable: true),
                    silent_after = table.Column<int>(type: "integer", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_refresh_runs", x => x.id);
                    table.CheckConstraint("ck_refresh_runs_scope", "scope IN (0, 1)");
                });

            migrationBuilder.CreateTable(
                name: "refresh_run_changes",
                schema: "playlists",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    run_id = table.Column<long>(type: "bigint", nullable: false),
                    deezer_track_id = table.Column<long>(type: "bigint", nullable: false),
                    artist = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    title = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    kind = table.Column<short>(type: "smallint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_refresh_run_changes", x => x.id);
                    table.CheckConstraint("ck_refresh_run_changes_kind", "kind IN (0, 1, 2, 3)");
                    table.ForeignKey(
                        name: "fk_refresh_run_changes_refresh_runs_run_id",
                        column: x => x.run_id,
                        principalSchema: "playlists",
                        principalTable: "refresh_runs",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "ix_refresh_run_changes_run_id",
                schema: "playlists",
                table: "refresh_run_changes",
                column: "run_id");

            migrationBuilder.CreateIndex(
                name: "ix_refresh_runs_at",
                schema: "playlists",
                table: "refresh_runs",
                column: "at");

            migrationBuilder.CreateIndex(
                name: "ix_refresh_runs_playlist_id_at",
                schema: "playlists",
                table: "refresh_runs",
                columns: new[] { "playlist_id", "at" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "refresh_run_changes",
                schema: "playlists");

            migrationBuilder.DropTable(
                name: "refresh_runs",
                schema: "playlists");
        }
    }
}
