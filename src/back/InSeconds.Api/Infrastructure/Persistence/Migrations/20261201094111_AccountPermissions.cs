using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AccountPermissions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "account_permissions",
                schema: "players",
                columns: table => new
                {
                    player_id = table.Column<Guid>(type: "uuid", nullable: false),
                    key = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    granted_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_account_permissions", x => new { x.player_id, x.key });
                    table.CheckConstraint("ck_account_permissions_key", "key ~ '^[a-z]+\\.[a-z_]+$'");
                    table.ForeignKey(
                        name: "fk_account_permissions_player_player_id",
                        column: x => x.player_id,
                        principalSchema: "players",
                        principalTable: "players",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            // L'accès Survie devient le droit « testeur » (mêmes comptes, même date d'octroi), puis l'ancienne table disparaît.
            migrationBuilder.Sql(
                "INSERT INTO players.account_permissions (player_id, key, granted_at) " +
                "SELECT player_id, 'players.tester', granted_at FROM runs.access;");

            migrationBuilder.DropTable(
                name: "access",
                schema: "runs");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "access",
                schema: "runs",
                columns: table => new
                {
                    player_id = table.Column<Guid>(type: "uuid", nullable: false),
                    granted_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_access", x => x.player_id);
                    table.ForeignKey(
                        name: "fk_access_players_player_id",
                        column: x => x.player_id,
                        principalSchema: "players",
                        principalTable: "players",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            // Seul le droit « testeur » revient : les autres droits n'ont pas d'équivalent avant cette migration.
            migrationBuilder.Sql(
                "INSERT INTO runs.access (player_id, granted_at) " +
                "SELECT player_id, granted_at FROM players.account_permissions WHERE key = 'players.tester';");

            migrationBuilder.DropTable(
                name: "account_permissions",
                schema: "players");
        }
    }
}
