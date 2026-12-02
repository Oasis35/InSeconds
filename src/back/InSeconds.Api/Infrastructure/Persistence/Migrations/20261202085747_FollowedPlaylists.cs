using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class FollowedPlaylists : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "followed_playlists",
                schema: "catalogue",
                columns: table => new
                {
                    deezer_playlist_id = table.Column<long>(type: "bigint", nullable: false),
                    title = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    track_count = table.Column<int>(type: "integer", nullable: false),
                    added_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    last_read_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    last_added = table.Column<int>(type: "integer", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_followed_playlists", x => x.deezer_playlist_id);
                });

            // La playlist de départ des suggestions (jusqu'ici codée en dur) : « Top Hits 2015 », 60 morceaux.
            migrationBuilder.Sql(
                "INSERT INTO catalogue.followed_playlists (deezer_playlist_id, title, track_count, added_at) " +
                "VALUES (5310238702, 'Top Hits 2015', 60, now())");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "followed_playlists",
                schema: "catalogue");
        }
    }
}
