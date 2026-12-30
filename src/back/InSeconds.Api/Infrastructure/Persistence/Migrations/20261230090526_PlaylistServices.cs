using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class _20261230090526_PlaylistServices : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropCheckConstraint(
            name: "ck_deezer_substitutions_origin",
            schema: "catalogue",
            table: "deezer_substitutions");

        migrationBuilder.AddColumn<int>(
            name: "service",
            schema: "playlists",
            table: "playlist_sources",
            type: "integer",
            nullable: true);

        migrationBuilder.AddCheckConstraint(
            name: "ck_playlist_sources_service",
            schema: "playlists",
            table: "playlist_sources",
            sql: "service IN (1, 2, 3)");

        // Les playlists déjà supprimées : jusqu'ici, seul le signe de l'identifiant disait leur service (négatif : Spotify).
        migrationBuilder.Sql("UPDATE playlists.playlist_sources SET service = CASE WHEN playlist_id < 0 THEN 2 ELSE 1 END WHERE deleted_at IS NOT NULL;");

        migrationBuilder.AddCheckConstraint(
            name: "ck_deezer_substitutions_origin",
            schema: "catalogue",
            table: "deezer_substitutions",
            sql: "origin IN (1, 2, 3, 4, 5)");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropCheckConstraint(
            name: "ck_deezer_substitutions_origin",
            schema: "catalogue",
            table: "deezer_substitutions");

        migrationBuilder.DropCheckConstraint(
            name: "ck_playlist_sources_service",
            schema: "playlists",
            table: "playlist_sources");

        migrationBuilder.DropColumn(
            name: "service",
            schema: "playlists",
            table: "playlist_sources");

        migrationBuilder.AddCheckConstraint(
            name: "ck_deezer_substitutions_origin",
            schema: "catalogue",
            table: "deezer_substitutions",
            sql: "origin IN (1, 2, 3, 4)");
    }
}
