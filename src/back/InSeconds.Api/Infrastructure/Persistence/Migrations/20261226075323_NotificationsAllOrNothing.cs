using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class _20261226075323_NotificationsAllOrNothing : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        // Qui avait tout coupé ne doit pas se remettre à recevoir : son abonnement part avec la colonne.
        migrationBuilder.Sql("DELETE FROM notifications.subscriptions WHERE disabled_types @> ARRAY['daily.reminder', 'daily.streak'];");

        migrationBuilder.DropColumn(
            name: "disabled_types",
            schema: "notifications",
            table: "subscriptions");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string[]>(
            name: "disabled_types",
            schema: "notifications",
            table: "subscriptions",
            type: "text[]",
            nullable: false,
            defaultValue: new string[0]);
    }
}
