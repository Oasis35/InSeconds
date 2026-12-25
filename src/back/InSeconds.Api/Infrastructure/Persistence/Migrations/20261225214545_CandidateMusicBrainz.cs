using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InSeconds.Api.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class _20261225214545_CandidateMusicBrainz : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(
            name: "isrc",
            schema: "catalogue",
            table: "candidates",
            type: "character varying(12)",
            maxLength: 12,
            nullable: true);

        migrationBuilder.AddColumn<DateTimeOffset>(
            name: "music_brainz_checked_at",
            schema: "catalogue",
            table: "candidates",
            type: "timestamp with time zone",
            nullable: true);

        migrationBuilder.AddColumn<string>(
            name: "music_brainz_country",
            schema: "catalogue",
            table: "candidates",
            type: "character varying(2)",
            maxLength: 2,
            nullable: true);

        migrationBuilder.AddColumn<bool>(
            name: "music_brainz_is_cover",
            schema: "catalogue",
            table: "candidates",
            type: "boolean",
            nullable: false,
            defaultValue: false);

        migrationBuilder.AddColumn<bool>(
            name: "music_brainz_is_live",
            schema: "catalogue",
            table: "candidates",
            type: "boolean",
            nullable: false,
            defaultValue: false);

        migrationBuilder.AddColumn<Guid>(
            name: "music_brainz_recording_id",
            schema: "catalogue",
            table: "candidates",
            type: "uuid",
            nullable: true);

        migrationBuilder.AddColumn<short>(
            name: "music_brainz_year",
            schema: "catalogue",
            table: "candidates",
            type: "smallint",
            nullable: true);

        migrationBuilder.AddCheckConstraint(
            name: "ck_candidates_music_brainz_year",
            schema: "catalogue",
            table: "candidates",
            sql: "music_brainz_year IS NULL OR music_brainz_year > 0");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropCheckConstraint(
            name: "ck_candidates_music_brainz_year",
            schema: "catalogue",
            table: "candidates");

        migrationBuilder.DropColumn(
            name: "isrc",
            schema: "catalogue",
            table: "candidates");

        migrationBuilder.DropColumn(
            name: "music_brainz_checked_at",
            schema: "catalogue",
            table: "candidates");

        migrationBuilder.DropColumn(
            name: "music_brainz_country",
            schema: "catalogue",
            table: "candidates");

        migrationBuilder.DropColumn(
            name: "music_brainz_is_cover",
            schema: "catalogue",
            table: "candidates");

        migrationBuilder.DropColumn(
            name: "music_brainz_is_live",
            schema: "catalogue",
            table: "candidates");

        migrationBuilder.DropColumn(
            name: "music_brainz_recording_id",
            schema: "catalogue",
            table: "candidates");

        migrationBuilder.DropColumn(
            name: "music_brainz_year",
            schema: "catalogue",
            table: "candidates");
    }
}
