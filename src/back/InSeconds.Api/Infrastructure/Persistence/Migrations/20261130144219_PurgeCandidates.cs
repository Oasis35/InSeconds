using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class PurgeCandidates : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Le sas « À valider » repart de zéro (l'import texte qui le remplissait est retiré) : candidats en attente et écartés compris.
            migrationBuilder.Sql("DELETE FROM catalogue.candidates;");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Les candidats supprimés ne se restaurent pas.
        }
    }
}
