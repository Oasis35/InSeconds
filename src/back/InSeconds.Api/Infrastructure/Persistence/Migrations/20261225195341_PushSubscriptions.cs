using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class PushSubscriptions : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.EnsureSchema(
            name: "notifications");

        migrationBuilder.CreateTable(
            name: "subscriptions",
            schema: "notifications",
            columns: table => new
            {
                id = table.Column<int>(type: "integer", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                player_id = table.Column<Guid>(type: "uuid", nullable: false),
                device_session_id = table.Column<int>(type: "integer", nullable: false),
                endpoint = table.Column<string>(type: "character varying(1000)", maxLength: 1000, nullable: false),
                p256dh = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                auth = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                language = table.Column<string>(type: "character varying(2)", maxLength: 2, nullable: false),
                disabled_types = table.Column<string[]>(type: "text[]", nullable: false),
                created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_subscriptions", x => x.id);
                table.ForeignKey(
                    name: "fk_subscriptions_device_sessions_device_session_id",
                    column: x => x.device_session_id,
                    principalSchema: "players",
                    principalTable: "device_sessions",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Cascade);
                table.ForeignKey(
                    name: "fk_subscriptions_players_player_id",
                    column: x => x.player_id,
                    principalSchema: "players",
                    principalTable: "players",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "vapid_keys",
            schema: "notifications",
            columns: table => new
            {
                id = table.Column<int>(type: "integer", nullable: false),
                public_key = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                protected_private_key = table.Column<string>(type: "text", nullable: false),
                created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_vapid_keys", x => x.id);
                table.CheckConstraint("ck_vapid_keys_single", "id = 1");
            });

        migrationBuilder.CreateIndex(
            name: "ix_subscriptions_device_session_id",
            schema: "notifications",
            table: "subscriptions",
            column: "device_session_id",
            unique: true);

        migrationBuilder.CreateIndex(
            name: "ix_subscriptions_endpoint",
            schema: "notifications",
            table: "subscriptions",
            column: "endpoint",
            unique: true);

        migrationBuilder.CreateIndex(
            name: "ix_subscriptions_player_id",
            schema: "notifications",
            table: "subscriptions",
            column: "player_id");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "subscriptions",
            schema: "notifications");

        migrationBuilder.DropTable(
            name: "vapid_keys",
            schema: "notifications");
    }
}
