using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class AddTrackArtistCountry : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(
            name: "artist_country",
            schema: "catalogue",
            table: "tracks",
            type: "character varying(2)",
            maxLength: 2,
            nullable: true);

        // Les morceaux déjà vérifiés pour l'année n'ont pas de pays : ils sont redemandés aux prochains contrôles de la nuit.
        migrationBuilder.Sql("UPDATE catalogue.tracks SET music_brainz_checked_at = NULL;");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(
            name: "artist_country",
            schema: "catalogue",
            table: "tracks");
    }
}
