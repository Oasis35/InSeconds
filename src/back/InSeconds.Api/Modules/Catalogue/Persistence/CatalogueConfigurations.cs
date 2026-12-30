using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Catalogue.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace InSeconds.Api.Modules.Catalogue.Persistence;

// Tables du schéma catalogue. Pas de navigation EF vers les autres modules : un défi
// référencera un morceau par son identifiant (la clé étrangère est déclarée du côté de Daily).

internal sealed class TrackConfiguration : IEntityTypeConfiguration<Track>
{
    /// <summary>Index unique de l'identifiant Deezer, reconnu dans l'erreur d'unicité par <see cref="TrackConflictExceptionHandler"/>.</summary>
    public const string DeezerIdIndex = "ix_tracks_deezer_track_id";

    public void Configure(EntityTypeBuilder<Track> builder)
    {
        builder.ToTable("tracks", DbSchemas.Catalogue, table => table.HasCheckConstraint(
            "ck_tracks_preview_status", "preview_status IN (0, 1, 2)"));
        builder.HasKey(t => t.Id);
        // Identifiant tiré d'une séquence dès l'ajout (et non par la base à l'insertion) : l'endpoint le met
        // dans sa réponse, construite avant que Wolverine n'enregistre la transaction.
        builder.Property(t => t.Id).UseHiLo("tracks_hilo", DbSchemas.Catalogue);
        builder.Property(t => t.DeezerTrackId).IsRequired();
        builder.HasIndex(t => t.DeezerTrackId).IsUnique().HasDatabaseName(DeezerIdIndex);
        builder.Property(t => t.Artist).IsRequired();
        builder.Property(t => t.Title).IsRequired();
        // alt_titles : text[], les autres titres acceptés comme bonne réponse (vide par défaut).
        builder.Property(t => t.AltTitles).HasColumnType("text[]").HasDefaultValueSql("'{}'::text[]");
        // preview_status : 0 inconnu, 1 disponible, 2 absent.
        builder.Property(t => t.PreviewStatus).HasConversion<short>();
        // preview_missing_since : depuis quand l'extrait est manquant (vide s'il ne l'est pas).
        builder.Property(t => t.PreviewMissingSince);
        // album_id : l'album chez Deezer (les genres se lisent sur lui) ; genres_checked_at : vide tant que ses genres n'ont pas été lus.
        builder.Property(t => t.AlbumId);
        builder.Property(t => t.GenresCheckedAt);
        // genres_manual : le genre a été saisi par l'admin (relu chez Deezer chaque mois).
        builder.Property(t => t.GenresManual).HasDefaultValue(false);
        // Les thèmes que l'admin a associés au morceau (un mode peut en tirer des playlists à thème) : table de jonction track_themes, supprimée avec le morceau ;
        // un thème que des morceaux ont ne se supprime pas (Restrict).
        builder.HasMany(t => t.Themes).WithMany().UsingEntity<Dictionary<string, object>>(
            TrackThemesTable,
            right => right.HasOne<Theme>().WithMany().HasForeignKey(ThemeIdColumn).OnDelete(DeleteBehavior.Restrict),
            left => left.HasOne<Track>().WithMany().HasForeignKey(TrackIdColumn).OnDelete(DeleteBehavior.Cascade),
            join =>
            {
                join.ToTable(TrackThemesTable, DbSchemas.Catalogue);
                join.HasKey(TrackIdColumn, ThemeIdColumn);
                // Les morceaux d'un thème se lisent par l'index suivant (les thèmes d'un morceau, par la clé).
                join.HasIndex(ThemeIdColumn);
            });
        // isrc : le code de l'enregistrement ; music_brainz_checked_at : quand MusicBrainz a répondu pour lui.
        builder.Property(t => t.Isrc).HasMaxLength(Track.IsrcLength);
        builder.Property(t => t.MusicBrainzCheckedAt);
        builder.Property(t => t.ArtistCountry).HasMaxLength(Track.CountryLength);
        // La forme de l'extrait : un blob de quelques Ko (bytea), le nom du fichier dont elle vient et sa date. Les requêtes du pool et des modes
        // ne lisent jamais l'entité entière (projections) : ce blob ne voyage qu'avec le contrôle nocturne et la réponse de démarrage.
        builder.Property(t => t.Waveform);
        builder.Property(t => t.WaveformSource).HasMaxLength(120);
        builder.Property(t => t.WaveformComputedAt);
        // Les genres du morceau (ceux de son album) : table de jonction track_genres, supprimée avec le morceau ou le genre.
        builder.HasMany(t => t.Genres).WithMany().UsingEntity<Dictionary<string, object>>(
            TrackGenresTable,
            right => right.HasOne<Genre>().WithMany().HasForeignKey(GenreIdColumn).OnDelete(DeleteBehavior.Cascade),
            left => left.HasOne<Track>().WithMany().HasForeignKey(TrackIdColumn).OnDelete(DeleteBehavior.Cascade),
            join =>
            {
                join.ToTable(TrackGenresTable, DbSchemas.Catalogue);
                join.HasKey(TrackIdColumn, GenreIdColumn);
                // Les genres d'un morceau se lisent par son identifiant : la clé commence par lui. Les morceaux d'un genre, par l'index suivant.
                join.HasIndex(GenreIdColumn);
            });
    }

    /// <summary>Table de jonction morceau ↔ genre.</summary>
    public const string TrackGenresTable = "track_genres";

    /// <summary>Table de jonction morceau ↔ thème.</summary>
    public const string TrackThemesTable = "track_themes";

    public const string ThemeIdColumn = "theme_id";

    public const string TrackIdColumn = "track_id";

    public const string GenreIdColumn = "genre_id";
}

internal sealed class GenreConfiguration : IEntityTypeConfiguration<Genre>
{
    /// <summary>Clé primaire des genres, reconnue dans l'erreur d'unicité par <see cref="TrackConflictExceptionHandler"/> (deux ajouts qui écrivent le même genre neuf).</summary>
    public const string PrimaryKey = "pk_genres";

    public void Configure(EntityTypeBuilder<Genre> builder)
    {
        builder.ToTable("genres", DbSchemas.Catalogue);
        builder.HasKey(g => g.Id).HasName(PrimaryKey);
        // L'identifiant est celui de Deezer : jamais généré par la base.
        builder.Property(g => g.Id).ValueGeneratedNever();
        builder.Property(g => g.Name).IsRequired();
    }
}

internal sealed class ThemeConfiguration : IEntityTypeConfiguration<Theme>
{
    /// <summary>Index unique du nom, reconnu dans l'erreur d'unicité (deux ajouts du même nom en même temps).</summary>
    public const string NameIndex = "ix_themes_name";

    public void Configure(EntityTypeBuilder<Theme> builder)
    {
        builder.ToTable("themes", DbSchemas.Catalogue);
        builder.HasKey(t => t.Id);
        builder.Property(t => t.Id).UseHiLo("themes_hilo", DbSchemas.Catalogue);
        // citext : « Films » et « films » sont le même thème (le schéma extensions est dans le search_path).
        builder.Property(t => t.Name).IsRequired().HasMaxLength(Theme.MaxNameLength).HasColumnType("citext");
        builder.HasIndex(t => t.Name).IsUnique().HasDatabaseName(NameIndex);
        builder.Property(t => t.Icon).HasMaxLength(Theme.MaxIconLength);
        builder.Property(t => t.CreatedAt).IsRequired();
    }
}

internal sealed class CandidateConfiguration : IEntityTypeConfiguration<Candidate>
{
    /// <summary>Index unique de l'identifiant Deezer : un morceau n'est candidat qu'une fois.</summary>
    public const string DeezerIdIndex = "ix_candidates_deezer_track_id";

    public void Configure(EntityTypeBuilder<Candidate> builder)
    {
        builder.ToTable("candidates", DbSchemas.Catalogue, table =>
        {
            table.HasCheckConstraint("ck_candidates_status", "status IN (0, 1, 2)");
            table.HasCheckConstraint("ck_candidates_preview_status", "preview_status IN (0, 1, 2)");
            table.HasCheckConstraint("ck_candidates_source", "source IN (0, 1, 2)");
            table.HasCheckConstraint("ck_candidates_priority", "priority IS NULL OR priority IN ('A', 'B', 'C')");
            table.HasCheckConstraint("ck_candidates_artist_fans", "artist_fans IS NULL OR artist_fans >= 0");
            table.HasCheckConstraint("ck_candidates_playlist_count", "playlist_count IS NULL OR playlist_count >= 1");
            table.HasCheckConstraint("ck_candidates_duration_seconds", "duration_seconds IS NULL OR duration_seconds >= 1");
            table.HasCheckConstraint("ck_candidates_music_brainz_year", "music_brainz_year IS NULL OR music_brainz_year > 0");
            table.HasCheckConstraint("ck_candidates_youtube_video_id", "youtube_video_id IS NULL OR length(youtube_video_id) = 11");
            table.HasCheckConstraint("ck_candidates_youtube_state", "youtube_state IS NULL OR youtube_state IN (0, 1, 2, 3)");
            table.HasCheckConstraint("ck_candidates_youtube_search_attempts", "youtube_search_attempts >= 0");
        });
        builder.HasKey(c => c.Id);
        builder.Property(c => c.YoutubeVideoId).HasMaxLength(Candidate.YoutubeVideoIdLength);
        builder.Property(c => c.YoutubeState).HasConversion<short?>();
        builder.Property(c => c.Isrc).HasMaxLength(Track.IsrcLength);
        builder.Property(c => c.MusicBrainzCountry).HasMaxLength(Track.CountryLength);
        builder.Property(c => c.YoutubeSearchAttempts).HasDefaultValue((short)0);
        // Identifiant tiré d'une séquence dès l'ajout : les messages de lecture le portent avant l'enregistrement de la transaction.
        builder.Property(c => c.Id).UseHiLo("candidates_hilo", DbSchemas.Catalogue);
        builder.Property(c => c.DeezerTrackId).IsRequired();
        builder.HasIndex(c => c.DeezerTrackId).IsUnique().HasDatabaseName(DeezerIdIndex);
        builder.Property(c => c.Priority).HasMaxLength(Candidate.MaxPriorityLength);
        builder.Property(c => c.Status).HasConversion<short>();
        builder.Property(c => c.PreviewStatus).HasConversion<short>();
        builder.Property(c => c.Source).HasConversion<short>().HasDefaultValue(CandidateSource.Manual);
        // Vide : pas au vote des contributeurs.
        builder.Property(c => c.VoteOpenedAt);
        builder.Property(c => c.CreatedAt).IsRequired();
        // Ignoré : calculé depuis DismissedAt.
        builder.Ignore(c => c.IsDismissed);
        builder.Ignore(c => c.IsInVote);
        builder.Ignore(c => c.NeedsArtistFans);
        builder.Ignore(c => c.NeedsTrackRead);
    }
}

internal sealed class FollowedPlaylistConfiguration : IEntityTypeConfiguration<FollowedPlaylist>
{
    /// <summary>Clé primaire : une playlist n'est suivie qu'une fois.</summary>
    public const string PrimaryKey = "pk_followed_playlists";

    public void Configure(EntityTypeBuilder<FollowedPlaylist> builder)
    {
        builder.ToTable("followed_playlists", DbSchemas.Catalogue);
        builder.HasKey(p => p.DeezerPlaylistId).HasName(PrimaryKey);
        // L'identifiant est celui de Deezer : jamais généré par la base.
        builder.Property(p => p.DeezerPlaylistId).ValueGeneratedNever();
        builder.Property(p => p.Title).IsRequired().HasMaxLength(FollowedPlaylist.MaxTitleLength);
        builder.Property(p => p.TrackCount).IsRequired();
        builder.Property(p => p.AddedAt).IsRequired();
    }
}

internal sealed class DeezerSubstitutionConfiguration : IEntityTypeConfiguration<DeezerSubstitution>
{
    /// <summary>Un couple (original, remplaçant) n'existe qu'une fois : un couple refusé n'est jamais reproposé.</summary>
    public const string PairIndex = "ix_deezer_substitutions_pair";

    /// <summary>Un original n'a qu'un remplacement actif à la fois.</summary>
    public const string ActiveOriginalIndex = "ix_deezer_substitutions_active_original";

    public const string DormantIndex = "ix_deezer_substitutions_status_last_read_at";

    public void Configure(EntityTypeBuilder<DeezerSubstitution> builder)
    {
        builder.ToTable("deezer_substitutions", DbSchemas.Catalogue, table =>
        {
            table.HasCheckConstraint("ck_deezer_substitutions_kind", "kind IN (1, 2)");
            table.HasCheckConstraint("ck_deezer_substitutions_status", "status IN (0, 1)");
            table.HasCheckConstraint("ck_deezer_substitutions_origin", "origin IN (1, 2, 3, 4, 5)");
            table.HasCheckConstraint("ck_deezer_substitutions_decision", "decision IN (0, 1, 2)");
            table.HasCheckConstraint("ck_deezer_substitutions_found_by", "found_by IS NULL OR found_by IN (1, 2, 3)");
            table.HasCheckConstraint("ck_deezer_substitutions_distinct", "original_deezer_track_id <> replacement_deezer_track_id");
        });
        builder.HasKey(s => s.Id).HasName("pk_deezer_substitutions");
        // Insérée par SQL direct (la recherche n'est jamais sous la transaction d'un handler) : identité de la base, pas HiLo.
        builder.Property(s => s.Id).UseIdentityByDefaultColumn();
        builder.Property(s => s.OriginalDeezerTrackId).IsRequired();
        builder.Property(s => s.ReplacementDeezerTrackId).IsRequired();
        builder.Property(s => s.OriginalArtist).IsRequired().HasMaxLength(DeezerSubstitution.MaxTextLength);
        builder.Property(s => s.OriginalTitle).IsRequired().HasMaxLength(DeezerSubstitution.MaxTextLength);
        builder.Property(s => s.ReplacementArtist).IsRequired().HasMaxLength(DeezerSubstitution.MaxTextLength);
        builder.Property(s => s.ReplacementTitle).IsRequired().HasMaxLength(DeezerSubstitution.MaxTextLength);
        builder.Property(s => s.Isrc).HasMaxLength(DeezerSubstitution.IsrcLength);
        builder.Property(s => s.Kind).HasConversion<short>();
        builder.Property(s => s.Origin).HasConversion<short>();
        builder.Property(s => s.Status).HasConversion<short>();
        builder.Property(s => s.Decision).HasConversion<short>().HasDefaultValue(SubstitutionDecision.Unreviewed);
        builder.Property(s => s.MatchReasons).HasMaxLength(DeezerSubstitution.MaxReasonsLength);
        builder.Property(s => s.CreatedAt).IsRequired();
        builder.Property(s => s.LastReadAt).IsRequired();
        builder.HasIndex(s => new { s.OriginalDeezerTrackId, s.ReplacementDeezerTrackId }).IsUnique().HasDatabaseName(PairIndex);
        builder.HasIndex(s => s.OriginalDeezerTrackId).IsUnique().HasFilter("status = 0").HasDatabaseName(ActiveOriginalIndex);
        builder.HasIndex(s => new { s.Status, s.LastReadAt }).HasDatabaseName(DormantIndex);
    }
}

internal sealed class AnswerSuggestionConfiguration : IEntityTypeConfiguration<AnswerSuggestion>
{
    /// <summary>Index sur la date de dernier passage : la purge nocturne la parcourt.</summary>
    public const string LastSeenIndex = "ix_answer_suggestions_last_seen_at";

    public void Configure(EntityTypeBuilder<AnswerSuggestion> builder)
    {
        builder.ToTable("answer_suggestions", DbSchemas.Catalogue);
        builder.HasKey(s => s.Key).HasName("pk_answer_suggestions");
        builder.Property(s => s.Key).HasMaxLength(AnswerSuggestion.MaxSearchTextLength);
        builder.Property(s => s.Artist).IsRequired().HasMaxLength(AnswerSuggestion.MaxTextLength);
        builder.Property(s => s.Title).IsRequired().HasMaxLength(AnswerSuggestion.MaxTextLength);
        builder.Property(s => s.SearchText).IsRequired().HasMaxLength(AnswerSuggestion.MaxSearchTextLength);
        builder.Property(s => s.LastSeenAt).IsRequired();
        builder.HasIndex(s => s.LastSeenAt).HasDatabaseName(LastSeenIndex);
    }
}

internal sealed class CandidateProposalConfiguration : IEntityTypeConfiguration<CandidateProposal>
{
    /// <summary>Index unique (joueur, morceau Deezer) : un joueur ne propose un morceau qu'une fois.</summary>
    public const string PlayerTrackIndex = "ix_candidate_proposals_player_track";

    public void Configure(EntityTypeBuilder<CandidateProposal> builder)
    {
        builder.ToTable("candidate_proposals", DbSchemas.Catalogue, table =>
            table.HasCheckConstraint("ck_candidate_proposals_outcome", "outcome IN (0, 1, 2, 3)"));
        builder.HasKey(p => p.Id);
        builder.Property(p => p.Id).UseHiLo("candidate_proposals_hilo", DbSchemas.Catalogue);
        builder.Property(p => p.PlayerId).IsRequired();
        builder.Property(p => p.DeezerTrackId).IsRequired();
        builder.HasIndex(p => new { p.PlayerId, p.DeezerTrackId }).IsUnique().HasDatabaseName(PlayerTrackIndex);
        builder.Property(p => p.Artist).IsRequired().HasMaxLength(CandidateProposal.MaxTextLength);
        builder.Property(p => p.Title).IsRequired().HasMaxLength(CandidateProposal.MaxTextLength);
        builder.Property(p => p.ProposedAt).IsRequired();
        // Aucune clé vers catalogue.candidates : l'ajout au pool supprime le candidat, l'historique reste.
        builder.Property(p => p.Outcome).HasConversion<short>();
        // La clé étrangère vers le joueur est déclarée par le nom du type : Catalogue n'utilise de Players que son dossier Contracts.
        builder.HasOne("InSeconds.Api.Modules.Players.Domain.Player", navigationName: null).WithMany()
            .HasForeignKey(nameof(CandidateProposal.PlayerId)).OnDelete(DeleteBehavior.Restrict);
    }
}

internal sealed class CandidateVoteConfiguration : IEntityTypeConfiguration<CandidateVote>
{
    /// <summary>Clé primaire (candidat, joueur) : une voix par joueur et par candidat.</summary>
    public const string PrimaryKey = "pk_candidate_votes";

    public void Configure(EntityTypeBuilder<CandidateVote> builder)
    {
        builder.ToTable("candidate_votes", DbSchemas.Catalogue, table =>
            table.HasCheckConstraint("ck_candidate_votes_choice", "choice IN (0, 1, 2)"));
        builder.HasKey(v => new { v.CandidateId, v.PlayerId }).HasName(PrimaryKey);
        builder.Property(v => v.Choice).HasConversion<short>();
        builder.Property(v => v.VotedAt).IsRequired();
        builder.Property(v => v.UpdatedAt).IsRequired();
        // Les voix partent avec le candidat (ajouté au pool ou retiré) ; l'historique garde ce qui doit rester.
        builder.HasOne<Candidate>().WithMany().HasForeignKey(v => v.CandidateId).OnDelete(DeleteBehavior.Cascade);
        // Clé vers le joueur déclarée par le nom du type (Catalogue n'utilise de Players que son dossier Contracts) ; les voix sont effacées avant le joueur.
        builder.HasOne("InSeconds.Api.Modules.Players.Domain.Player", navigationName: null).WithMany()
            .HasForeignKey(nameof(CandidateVote.PlayerId)).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(v => v.PlayerId);
    }
}

internal sealed class CandidateVoteHistoryConfiguration : IEntityTypeConfiguration<CandidateVoteHistory>
{
    /// <summary>Index unique (joueur, morceau Deezer) : un joueur n'a qu'une ligne d'historique par morceau.</summary>
    public const string PlayerTrackIndex = "ix_candidate_vote_history_player_track";

    public void Configure(EntityTypeBuilder<CandidateVoteHistory> builder)
    {
        builder.ToTable("candidate_vote_history", DbSchemas.Catalogue, table =>
        {
            table.HasCheckConstraint("ck_candidate_vote_history_choice", "choice IN (0, 1, 2)");
            table.HasCheckConstraint("ck_candidate_vote_history_outcome", "outcome IN (0, 1, 2)");
        });
        builder.HasKey(h => h.Id);
        builder.Property(h => h.Id).UseHiLo("candidate_vote_history_hilo", DbSchemas.Catalogue);
        builder.Property(h => h.PlayerId).IsRequired();
        builder.Property(h => h.DeezerTrackId).IsRequired();
        builder.HasIndex(h => new { h.PlayerId, h.DeezerTrackId }).IsUnique().HasDatabaseName(PlayerTrackIndex);
        builder.HasIndex(h => h.DeezerTrackId);
        builder.Property(h => h.Artist).IsRequired().HasMaxLength(CandidateVoteHistory.MaxTextLength);
        builder.Property(h => h.Title).IsRequired().HasMaxLength(CandidateVoteHistory.MaxTextLength);
        builder.Property(h => h.Choice).HasConversion<short>();
        builder.Property(h => h.VotedAt).IsRequired();
        // Aucune clé vers catalogue.candidates : l'ajout au pool supprime le candidat, l'historique reste.
        builder.Property(h => h.Outcome).HasConversion<short>();
        builder.HasOne("InSeconds.Api.Modules.Players.Domain.Player", navigationName: null).WithMany()
            .HasForeignKey(nameof(CandidateVoteHistory.PlayerId)).OnDelete(DeleteBehavior.Restrict);
    }
}

internal sealed class TrackReleaseYearConfiguration : IEntityTypeConfiguration<TrackReleaseYear>
{
    public void Configure(EntityTypeBuilder<TrackReleaseYear> builder)
    {
        builder.ToTable("track_release_years", DbSchemas.Catalogue);
        // L'identifiant est celui de Deezer, jamais généré ici.
        builder.HasKey(y => y.DeezerTrackId);
        builder.Property(y => y.DeezerTrackId).ValueGeneratedNever();
        builder.Property(y => y.Isrc).HasMaxLength(Track.IsrcLength);
    }
}
