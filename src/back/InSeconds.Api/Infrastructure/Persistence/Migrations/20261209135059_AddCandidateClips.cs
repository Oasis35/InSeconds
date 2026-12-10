using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddCandidateClips : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "youtube_checked_at",
                schema: "catalogue",
                table: "candidates",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<short>(
                name: "youtube_search_attempts",
                schema: "catalogue",
                table: "candidates",
                type: "smallint",
                nullable: false,
                defaultValue: (short)0);

            migrationBuilder.AddColumn<short>(
                name: "youtube_state",
                schema: "catalogue",
                table: "candidates",
                type: "smallint",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "youtube_video_id",
                schema: "catalogue",
                table: "candidates",
                type: "character varying(11)",
                maxLength: 11,
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "ck_candidates_youtube_search_attempts",
                schema: "catalogue",
                table: "candidates",
                sql: "youtube_search_attempts >= 0");

            migrationBuilder.AddCheckConstraint(
                name: "ck_candidates_youtube_state",
                schema: "catalogue",
                table: "candidates",
                sql: "youtube_state IS NULL OR youtube_state IN (0, 1, 2, 3)");

            migrationBuilder.AddCheckConstraint(
                name: "ck_candidates_youtube_video_id",
                schema: "catalogue",
                table: "candidates",
                sql: "youtube_video_id IS NULL OR length(youtube_video_id) = 11");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_candidates_youtube_search_attempts",
                schema: "catalogue",
                table: "candidates");

            migrationBuilder.DropCheckConstraint(
                name: "ck_candidates_youtube_state",
                schema: "catalogue",
                table: "candidates");

            migrationBuilder.DropCheckConstraint(
                name: "ck_candidates_youtube_video_id",
                schema: "catalogue",
                table: "candidates");

            migrationBuilder.DropColumn(
                name: "youtube_checked_at",
                schema: "catalogue",
                table: "candidates");

            migrationBuilder.DropColumn(
                name: "youtube_search_attempts",
                schema: "catalogue",
                table: "candidates");

            migrationBuilder.DropColumn(
                name: "youtube_state",
                schema: "catalogue",
                table: "candidates");

            migrationBuilder.DropColumn(
                name: "youtube_video_id",
                schema: "catalogue",
                table: "candidates");
        }
    }
}
