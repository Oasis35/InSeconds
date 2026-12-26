using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class _20261226154933_PlaylistImports : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "playlist_imports",
            schema: "playlists",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                creator_id = table.Column<Guid>(type: "uuid", nullable: false),
                link = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                title = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                cover_url = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: true),
                track_count = table.Column<int>(type: "integer", nullable: false),
                error_code = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                started_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_playlist_imports", x => x.id);
                table.ForeignKey(
                    name: "fk_playlist_imports_players_creator_id",
                    column: x => x.creator_id,
                    principalSchema: "players",
                    principalTable: "players",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateIndex(
            name: "ix_playlist_imports_creator_id",
            schema: "playlists",
            table: "playlist_imports",
            column: "creator_id");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "playlist_imports",
            schema: "playlists");
    }
}
