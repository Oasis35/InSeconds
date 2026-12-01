using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AdminInPermissions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Le rôle admin passe dans la table de droits : copie de chaque admin, puis contrôle du compte (échec, donc migration annulée,
            // si une ligne manque) avant de supprimer la colonne.
            migrationBuilder.Sql("""
                INSERT INTO players.account_permissions (player_id, key, granted_at)
                SELECT player_id, 'players.admin', now() FROM players.accounts WHERE is_admin
                ON CONFLICT DO NOTHING;

                DO $$
                BEGIN
                    IF (SELECT count(*) FROM players.accounts WHERE is_admin)
                       <> (SELECT count(*) FROM players.account_permissions WHERE key = 'players.admin') THEN
                        RAISE EXCEPTION 'Copie des admins incomplète : colonne is_admin conservée.';
                    END IF;
                END $$;
                """);

            migrationBuilder.DropColumn(
                name: "is_admin",
                schema: "players",
                table: "accounts");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "is_admin",
                schema: "players",
                table: "accounts",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.Sql("""
                UPDATE players.accounts a SET is_admin = true
                 WHERE EXISTS (SELECT 1 FROM players.account_permissions p WHERE p.player_id = a.player_id AND p.key = 'players.admin');
                DELETE FROM players.account_permissions WHERE key = 'players.admin';
                """);
        }
    }
}
