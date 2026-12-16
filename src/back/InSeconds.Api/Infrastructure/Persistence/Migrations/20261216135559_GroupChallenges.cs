using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class GroupChallenges : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateSequence(
                name: "group_challenges_hilo",
                schema: "playlists",
                incrementBy: 10);

            migrationBuilder.CreateTable(
                name: "group_challenges",
                schema: "playlists",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false),
                    challenge_id = table.Column<int>(type: "integer", nullable: false),
                    group_id = table.Column<int>(type: "integer", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    expires_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    ended_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_group_challenges", x => x.id);
                    table.ForeignKey(
                        name: "fk_group_challenges_groups_group_id",
                        column: x => x.group_id,
                        principalSchema: "social",
                        principalTable: "groups",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_group_challenges_playlist_challenges_challenge_id",
                        column: x => x.challenge_id,
                        principalSchema: "playlists",
                        principalTable: "playlist_challenges",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "ix_group_challenges_challenge_id_group_id",
                schema: "playlists",
                table: "group_challenges",
                columns: new[] { "challenge_id", "group_id" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_group_challenges_expires_at",
                schema: "playlists",
                table: "group_challenges",
                column: "expires_at",
                filter: "ended_at IS NULL");

            migrationBuilder.CreateIndex(
                name: "ix_group_challenges_open_group",
                schema: "playlists",
                table: "group_challenges",
                column: "group_id",
                unique: true,
                filter: "ended_at IS NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "group_challenges",
                schema: "playlists");

            migrationBuilder.DropSequence(
                name: "group_challenges_hilo",
                schema: "playlists");
        }
    }
}
