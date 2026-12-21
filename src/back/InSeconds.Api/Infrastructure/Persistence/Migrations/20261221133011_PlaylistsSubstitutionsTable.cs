using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class PlaylistsSubstitutionsTable : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "deezer_substitutions",
                schema: "catalogue",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    original_deezer_track_id = table.Column<long>(type: "bigint", nullable: false),
                    original_artist = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                    original_title = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                    original_duration_seconds = table.Column<int>(type: "integer", nullable: true),
                    replacement_deezer_track_id = table.Column<long>(type: "bigint", nullable: false),
                    replacement_artist = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                    replacement_title = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                    replacement_album_id = table.Column<long>(type: "bigint", nullable: true),
                    replacement_duration_seconds = table.Column<int>(type: "integer", nullable: true),
                    isrc = table.Column<string>(type: "character varying(12)", maxLength: 12, nullable: true),
                    kind = table.Column<short>(type: "smallint", nullable: false),
                    origin = table.Column<short>(type: "smallint", nullable: false),
                    status = table.Column<short>(type: "smallint", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    rejected_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    last_read_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_deezer_substitutions", x => x.id);
                    table.CheckConstraint("ck_deezer_substitutions_distinct", "original_deezer_track_id <> replacement_deezer_track_id");
                    table.CheckConstraint("ck_deezer_substitutions_kind", "kind IN (1, 2)");
                    table.CheckConstraint("ck_deezer_substitutions_origin", "origin IN (1, 2, 3, 4)");
                    table.CheckConstraint("ck_deezer_substitutions_status", "status IN (0, 1)");
                });

            migrationBuilder.CreateIndex(
                name: "ix_deezer_substitutions_active_original",
                schema: "catalogue",
                table: "deezer_substitutions",
                column: "original_deezer_track_id",
                unique: true,
                filter: "status = 0");

            migrationBuilder.CreateIndex(
                name: "ix_deezer_substitutions_pair",
                schema: "catalogue",
                table: "deezer_substitutions",
                columns: new[] { "original_deezer_track_id", "replacement_deezer_track_id" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_deezer_substitutions_status_last_read_at",
                schema: "catalogue",
                table: "deezer_substitutions",
                columns: new[] { "status", "last_read_at" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "deezer_substitutions",
                schema: "catalogue");
        }
    }
}
