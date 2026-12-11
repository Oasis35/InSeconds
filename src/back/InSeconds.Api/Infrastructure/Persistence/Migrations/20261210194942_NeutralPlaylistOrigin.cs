using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class NeutralPlaylistOrigin : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Le défi garde le lien canonique d'où sa playlist convertie a été lue, plus le seul identifiant Spotify : on renomme la colonne, on l'élargit et on
            // reconstruit le lien des défis existants.
            migrationBuilder.RenameColumn(
                name: "spotify_playlist_id",
                schema: "playlists",
                table: "playlist_challenges",
                newName: "origin_reference");

            migrationBuilder.AlterColumn<string>(
                name: "origin_reference",
                schema: "playlists",
                table: "playlist_challenges",
                type: "character varying(300)",
                maxLength: 300,
                nullable: true,
                oldClrType: typeof(string),
                oldType: "character varying(32)",
                oldMaxLength: 32,
                oldNullable: true);

            migrationBuilder.Sql(
                "UPDATE playlists.playlist_challenges SET origin_reference = 'https://open.spotify.com/playlist/' || origin_reference WHERE origin_reference IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(
                "UPDATE playlists.playlist_challenges SET origin_reference = substring(origin_reference from '[^/]+$') WHERE origin_reference IS NOT NULL");

            migrationBuilder.AlterColumn<string>(
                name: "origin_reference",
                schema: "playlists",
                table: "playlist_challenges",
                type: "character varying(32)",
                maxLength: 32,
                nullable: true,
                oldClrType: typeof(string),
                oldType: "character varying(300)",
                oldMaxLength: 300,
                oldNullable: true);

            migrationBuilder.RenameColumn(
                name: "origin_reference",
                schema: "playlists",
                table: "playlist_challenges",
                newName: "spotify_playlist_id");
        }
    }
}
