using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.Api.Modules.Playlists.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace InSeconds.Api.Modules.Playlists.Persistence;

// Tables du schéma playlists. La clé étrangère vers players.players est déclarée **par le nom du type** : Playlists n'utilise des autres modules que
// leur dossier Contracts.

internal sealed class ChallengeConfiguration : IEntityTypeConfiguration<Challenge>
{
    /// <summary>Index unique du code : le lien d'un défi.</summary>
    public const string CodeIndex = "ix_playlist_challenges_code";

    public void Configure(EntityTypeBuilder<Challenge> builder)
    {
        builder.ToTable("playlist_challenges", DbSchemas.Playlists);
        builder.HasKey(c => c.Id);
        // Identifiant tiré d'une séquence dès l'ajout : la création le rend avant l'enregistrement par Wolverine.
        builder.Property(c => c.Id).UseHiLo("playlist_challenges_hilo", DbSchemas.Playlists);
        builder.Property(c => c.Code).HasColumnType("char(8)").IsRequired();
        builder.HasIndex(c => c.Code).IsUnique().HasDatabaseName(CodeIndex);
        builder.Property(c => c.PlaylistTitle).HasMaxLength(Challenge.PlaylistTitleLength).IsRequired();
        builder.Property(c => c.PlaylistCoverUrl).HasMaxLength(Challenge.PlaylistCoverUrlLength);
        builder.Property(c => c.OriginReference).HasMaxLength(Challenge.OriginReferenceLength);
        builder.Property(c => c.HandMade).HasDefaultValue(false);
        // Deux nombres du tirage (jamais un morceau) : le « sur N » des morceaux vus et la taille annoncée, pour dire les nouveaux titres.
        builder.Property(c => c.PlayableTracks);
        builder.Property(c => c.AnnouncedTracks);
        // Pour compter les défis d'un joueur, retrouver ceux à effacer avec lui et ce qu'il a déjà tiré sur une playlist.
        builder.HasIndex(c => new { c.CreatorId, c.PlaylistId });
        // Pour la purge des défis sans partie.
        builder.HasIndex(c => c.LastPlayedAt);
        // Les défis d'un joueur partent avant lui (PlaylistsPlayerData).
        builder.HasOne("InSeconds.Api.Modules.Players.Domain.Player", navigationName: null).WithMany()
            .HasForeignKey(nameof(Challenge.CreatorId)).OnDelete(DeleteBehavior.Restrict);
        builder.HasMany(c => c.Tracks).WithOne().HasForeignKey(t => t.ChallengeId).OnDelete(DeleteBehavior.Cascade);
        builder.Navigation(c => c.Tracks).UsePropertyAccessMode(PropertyAccessMode.Field);
    }
}

internal sealed class ChallengeTrackConfiguration : IEntityTypeConfiguration<ChallengeTrack>
{
    public void Configure(EntityTypeBuilder<ChallengeTrack> builder)
    {
        builder.ToTable("playlist_challenge_tracks", DbSchemas.Playlists, table =>
        {
            table.HasCheckConstraint("ck_playlist_challenge_tracks_substitution", "substitution IN (1, 2)");
            table.HasCheckConstraint("ck_playlist_challenge_tracks_substituted_from", "(substitution IS NULL) = (substituted_from_track_id IS NULL)");
        });
        builder.HasKey(t => new { t.ChallengeId, t.Position });
        builder.Property(t => t.Artist).HasMaxLength(ChallengeTrack.TextLength).IsRequired();
        builder.Property(t => t.Title).HasMaxLength(ChallengeTrack.TextLength).IsRequired();
        builder.Property(t => t.DisplayTitle).HasMaxLength(ChallengeTrack.TextLength).IsRequired();
        builder.Property(t => t.CoverUrl).HasMaxLength(ChallengeTrack.CoverUrlLength);
        builder.Property(t => t.Substitution).HasConversion<short?>();
    }
}

internal sealed class GroupChallengeConfiguration : IEntityTypeConfiguration<GroupChallenge>
{
    /// <summary>Index unique partiel : un groupe n'a qu'un défi non clos à la fois (filet de sécurité sous le verrou du groupe).</summary>
    public const string OpenPerGroupIndex = "ix_group_challenges_open_group";

    public void Configure(EntityTypeBuilder<GroupChallenge> builder)
    {
        builder.ToTable("group_challenges", DbSchemas.Playlists);
        builder.HasKey(g => g.Id);
        builder.Property(g => g.Id).UseHiLo("group_challenges_hilo", DbSchemas.Playlists);
        // Un défi n'est proposé qu'une fois à un même groupe.
        builder.HasIndex(g => new { g.ChallengeId, g.GroupId });
        builder.HasIndex(g => g.GroupId).IsUnique().HasFilter("ended_at IS NULL").HasDatabaseName(OpenPerGroupIndex);
        // Pour la tâche de nuit qui marque comme clos les défis périmés.
        builder.HasIndex(g => g.ExpiresAt).HasFilter("ended_at IS NULL");
        builder.HasOne<Challenge>().WithMany().HasForeignKey(g => g.ChallengeId).OnDelete(DeleteBehavior.Cascade);
        // Le groupe est celui de Social, déclaré par le nom du type : un groupe supprimé emporte ses défis de groupe.
        builder.HasOne("InSeconds.Api.Modules.Social.Domain.Group", navigationName: null).WithMany()
            .HasForeignKey(nameof(GroupChallenge.GroupId)).OnDelete(DeleteBehavior.Cascade);
    }
}

internal sealed class PlaylistImportConfiguration : IEntityTypeConfiguration<PlaylistImport>
{
    public void Configure(EntityTypeBuilder<PlaylistImport> builder)
    {
        builder.ToTable("playlist_imports", DbSchemas.Playlists);
        builder.HasKey(i => i.Id);
        builder.Property(i => i.Id).ValueGeneratedNever();
        builder.Property(i => i.Link).HasMaxLength(PlaylistImport.LinkLength).IsRequired();
        builder.Property(i => i.Title).HasMaxLength(Challenge.PlaylistTitleLength).IsRequired();
        builder.Property(i => i.CoverUrl).HasMaxLength(Challenge.PlaylistCoverUrlLength);
        builder.Property(i => i.ErrorCode).HasMaxLength(PlaylistImport.ErrorCodeLength);
        builder.HasIndex(i => i.CreatorId);
        builder.HasOne("InSeconds.Api.Modules.Players.Domain.Player", navigationName: null).WithMany()
            .HasForeignKey(nameof(PlaylistImport.CreatorId)).OnDelete(DeleteBehavior.Restrict);
    }
}

public sealed class EfPlaylistImportStore(InSecondsDbContext db) : IPlaylistImportStore
{
    public void Add(PlaylistImport import) => db.Add(import);

    public Task<PlaylistImport?> FindAsync(Guid id, CancellationToken ct) => db.Set<PlaylistImport>().FirstOrDefaultAsync(i => i.Id == id, ct);

    public async Task<IReadOnlyList<PlaylistImport>> ListAsync(Guid creatorId, CancellationToken ct) =>
        await db.Set<PlaylistImport>().Where(i => i.CreatorId == creatorId).OrderByDescending(i => i.CreatedAt).ToListAsync(ct);

    public async Task<IReadOnlyList<DateTimeOffset>> PendingCreatedAtAsync(DateTimeOffset now, CancellationToken ct)
    {
        var waitingSince = now - PlaylistImport.StaleWaitingAfter;
        var runningSince = now - PlaylistImport.StaleRunningAfter;
        return await db.Set<PlaylistImport>()
            .Where(i => i.ErrorCode == null && (i.StartedAt == null ? i.CreatedAt > waitingSince : i.StartedAt > runningSince))
            .Select(i => i.CreatedAt)
            .ToListAsync(ct);
    }

    public Task MarkStartedAsync(Guid id, DateTimeOffset now, CancellationToken ct) =>
        db.Set<PlaylistImport>().Where(i => i.Id == id).ExecuteUpdateAsync(s => s.SetProperty(i => i.StartedAt, (DateTimeOffset?)now), ct);

    public Task FailAsync(Guid id, string errorCode, CancellationToken ct) =>
        db.Set<PlaylistImport>().Where(i => i.Id == id).ExecuteUpdateAsync(s => s.SetProperty(i => i.ErrorCode, errorCode), ct);

    public async Task<bool> DeleteAsync(Guid id, CancellationToken ct) => await db.Set<PlaylistImport>().Where(i => i.Id == id).ExecuteDeleteAsync(ct) > 0;

    public Task<int> PurgeBeforeAsync(DateTimeOffset cutoff, CancellationToken ct) => db.Set<PlaylistImport>().Where(i => i.CreatedAt < cutoff).ExecuteDeleteAsync(ct);
}

internal sealed class PlaylistSourceConfiguration : IEntityTypeConfiguration<PlaylistSource>
{
    public void Configure(EntityTypeBuilder<PlaylistSource> builder)
    {
        builder.ToTable("playlist_sources", DbSchemas.Playlists, table => table.HasCheckConstraint("ck_playlist_sources_service", "service IN (1, 2, 3)"));
        // Une ligne par playlist Deezer ; l'identifiant est celui de Deezer, jamais généré ici.
        builder.HasKey(s => s.PlaylistId);
        builder.Property(s => s.PlaylistId).ValueGeneratedNever();
        builder.Property(s => s.CheckedAt).HasDefaultValueSql("'epoch'::timestamptz");
        builder.Property(s => s.Gone).HasDefaultValue(false);
        builder.Property(s => s.Checksum).HasMaxLength(64);
        builder.Property(s => s.PlayableTracks);
        builder.Property(s => s.SilentTracks);
        builder.Property(s => s.UnchangedStreak).HasDefaultValue(0);
        builder.Property(s => s.NextCheckAt);
        // Le nom et la date d'une playlist que son dernier créateur a supprimée : l'admin la garde un temps (sans aucun joueur).
        builder.Property(s => s.Title).HasMaxLength(Challenge.PlaylistTitleLength);
        builder.Property(s => s.Service);
        builder.Property(s => s.DeletedAt);
        // Pour trouver les plus anciennes à vérifier.
        builder.HasIndex(s => s.CheckedAt);
    }
}

internal sealed class RefreshRunConfiguration : IEntityTypeConfiguration<RefreshRun>
{
    public void Configure(EntityTypeBuilder<RefreshRun> builder)
    {
        builder.ToTable("refresh_runs", DbSchemas.Playlists);
        builder.HasKey(r => r.Id);
        builder.Property(r => r.Id).ValueGeneratedOnAdd();
        builder.Property(r => r.Scope).HasConversion<short>();
        builder.HasMany(r => r.Changes).WithOne().HasForeignKey(c => c.RunId).OnDelete(DeleteBehavior.Cascade);
        // Lire l'historique d'une playlist, la plus récente d'abord ; purger par date.
        builder.HasIndex(r => new { r.PlaylistId, r.At });
        builder.HasIndex(r => r.At);
        builder.ToTable(t => t.HasCheckConstraint("ck_refresh_runs_scope", "scope IN (0, 1)"));
    }
}

internal sealed class RefreshChangeConfiguration : IEntityTypeConfiguration<RefreshChange>
{
    public void Configure(EntityTypeBuilder<RefreshChange> builder)
    {
        builder.ToTable("refresh_run_changes", DbSchemas.Playlists);
        builder.HasKey(c => c.Id);
        builder.Property(c => c.Id).ValueGeneratedOnAdd();
        builder.Property(c => c.Artist).HasMaxLength(PoolAddition.TextLength).IsRequired();
        builder.Property(c => c.Title).HasMaxLength(PoolAddition.TextLength).IsRequired();
        builder.Property(c => c.ReplacementArtist).HasMaxLength(PoolAddition.TextLength);
        builder.Property(c => c.ReplacementTitle).HasMaxLength(PoolAddition.TextLength);
        builder.Property(c => c.Kind).HasConversion<short>();
        builder.ToTable(t => t.HasCheckConstraint("ck_refresh_run_changes_kind", "kind IN (0, 1, 2, 3, 4, 5)"));
    }
}

internal sealed class PoolAdditionConfiguration : IEntityTypeConfiguration<PoolAddition>
{
    public void Configure(EntityTypeBuilder<PoolAddition> builder)
    {
        builder.ToTable("playlist_pool_additions", DbSchemas.Playlists);
        // Un morceau n'est ajouté qu'une fois par créateur et par playlist.
        builder.HasKey(a => new { a.CreatorId, a.PlaylistId, a.DeezerTrackId });
        builder.Property(a => a.SourceKey).HasMaxLength(PoolAddition.SourceKeyLength).IsRequired();
        builder.Property(a => a.Artist).HasMaxLength(PoolAddition.TextLength).IsRequired();
        builder.Property(a => a.Title).HasMaxLength(PoolAddition.TextLength).IsRequired();
        builder.Property(a => a.DisplayTitle).HasMaxLength(PoolAddition.TextLength).IsRequired();
        builder.Property(a => a.CoverUrl).HasMaxLength(PoolAddition.CoverUrlLength);
        // 0 inconnu, 1 jouable, 2 muet : les lignes d'avant la colonne restent « inconnu » (tirées comme avant).
        builder.Property(a => a.PreviewState).HasConversion<short>().HasDefaultValue(PreviewState.Unknown);
        builder.Property(a => a.PreviewCheckedAt);
        builder.ToTable(t => t.HasCheckConstraint("ck_playlist_pool_additions_preview_state", "preview_state IN (0, 1, 2)"));
        // Les ajouts d'un joueur partent avant lui (PlaylistsPlayerData).
        builder.HasOne("InSeconds.Api.Modules.Players.Domain.Player", navigationName: null).WithMany()
            .HasForeignKey(nameof(PoolAddition.CreatorId)).OnDelete(DeleteBehavior.Restrict);
    }
}

internal sealed class PlaySessionConfiguration : IEntityTypeConfiguration<PlaySession>
{
    /// <summary>Index unique <c>(joueur, défi)</c> : une seule partie par joueur et par défi.</summary>
    public const string PlayerChallengeIndex = "ix_play_sessions_player_challenge";

    public void Configure(EntityTypeBuilder<PlaySession> builder)
    {
        builder.ToTable("play_sessions", DbSchemas.Playlists, table => table.HasCheckConstraint("ck_play_sessions_status", "status IN (0, 1, 2)"));
        builder.HasKey(s => s.Id);
        // Identifiant tiré d'une séquence dès l'ajout : la réponse de démarrage le porte avant l'enregistrement par Wolverine.
        builder.Property(s => s.Id).UseHiLo("play_sessions_hilo", DbSchemas.Playlists);
        // status : 0 en cours, 1 terminée, 2 abandonnée.
        builder.Property(s => s.Status).HasConversion<short>();
        builder.Property(s => s.TotalListenedSeconds).HasPrecision(6, 2);
        builder.Property(s => s.CurrentListenedSeconds).HasPrecision(4, 2);
        builder.Property(s => s.CurrentFailedSeconds).HasPrecision(4, 2);
        builder.Property(s => s.CurrentFailedAttempts).HasDefaultValue((short)0);
        builder.Property(s => s.CurrentHintLevel).HasDefaultValue((short)0);
        builder.Property(s => s.CurrentArtistFound).HasDefaultValue(false);
        builder.Property(s => s.CurrentTitleFound).HasDefaultValue(false);
        builder.HasIndex(s => new { s.PlayerId, s.ChallengeId }).IsUnique().HasDatabaseName(PlayerChallengeIndex);
        // Un défi supprimé (purge, effacement de son créateur) emporte les parties qu'on y a jouées.
        builder.HasOne<Challenge>().WithMany().HasForeignKey(s => s.ChallengeId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne("InSeconds.Api.Modules.Players.Domain.Player", navigationName: null).WithMany()
            .HasForeignKey(nameof(PlaySession.PlayerId)).OnDelete(DeleteBehavior.Restrict);
        builder.HasMany(s => s.Answers).WithOne().HasForeignKey(a => a.SessionId).OnDelete(DeleteBehavior.Cascade);
        builder.Navigation(s => s.Answers).UsePropertyAccessMode(PropertyAccessMode.Field);
    }
}

internal sealed class PlayAnswerConfiguration : IEntityTypeConfiguration<PlayAnswer>
{
    public void Configure(EntityTypeBuilder<PlayAnswer> builder)
    {
        builder.ToTable("play_answers", DbSchemas.Playlists);
        // Une réponse par morceau et par partie : le double envoi d'une même réponse ne passe jamais.
        builder.HasKey(a => new { a.SessionId, a.Position });
        builder.Property(a => a.ListenedSeconds).HasPrecision(4, 2);
        builder.Property(a => a.HintLevel).HasDefaultValue((short)0);
    }
}

// Implémentations publiques : Wolverine construit lui-même les dépendances des endpoints (code généré), et refuse une implémentation interne.

public sealed class EfGroupChallengeStore(InSecondsDbContext db) : IGroupChallengeStore
{
    // Espace du verrou consultatif des défis d'un groupe.
    private const int GroupLockNamespace = 0x50_4C_47_43; // « PLGC »

    public void Add(GroupChallenge groupChallenge) => db.Set<GroupChallenge>().Add(groupChallenge);

    public async Task LockGroupAsync(int groupId, CancellationToken ct)
    {
        if (db.Database.CurrentTransaction is null)
            throw new InvalidOperationException("L'ouverture d'un défi de groupe doit tourner dans une transaction.");
        await db.Database.ExecuteSqlAsync($"SELECT pg_advisory_xact_lock({GroupLockNamespace}, {groupId})", ct);
    }

    public Task<int> CloseExpiredAsync(DateTimeOffset now, int? groupId, CancellationToken ct) =>
        db.Set<GroupChallenge>().Where(g => g.EndedAt == null && g.ExpiresAt <= now && (groupId == null || g.GroupId == groupId))
            .ExecuteUpdateAsync(s => s.SetProperty(g => g.EndedAt, g => g.ExpiresAt), ct);

    public Task<GroupChallenge?> FindActiveOfGroupAsync(int groupId, DateTimeOffset now, CancellationToken ct) =>
        db.Set<GroupChallenge>().FirstOrDefaultAsync(g => g.GroupId == groupId && g.EndedAt == null && g.ExpiresAt > now, ct);

    public async Task<IReadOnlyList<GroupChallenge>> ListActiveAsync(int challengeId, IReadOnlyCollection<int> groupIds, DateTimeOffset now, CancellationToken ct) =>
        await db.Set<GroupChallenge>().AsNoTracking()
            .Where(g => g.ChallengeId == challengeId && groupIds.Contains(g.GroupId) && g.EndedAt == null && g.ExpiresAt > now)
            .OrderByDescending(g => g.CreatedAt).ToListAsync(ct);

    public async Task<IReadOnlyDictionary<int, int>> ActiveChallengeByGroupAsync(IReadOnlyCollection<int> groupIds, DateTimeOffset now, CancellationToken ct) =>
        (await db.Set<GroupChallenge>().AsNoTracking()
            .Where(g => groupIds.Contains(g.GroupId) && g.EndedAt == null && g.ExpiresAt > now)
            .Select(g => new { g.GroupId, g.ChallengeId, g.CreatedAt }).ToListAsync(ct))
        // Un seul défi ouvert par groupe (index partiel) : s'il y en avait deux, on garde le plus récent plutôt que d'échouer.
        .GroupBy(g => g.GroupId).ToDictionary(group => group.Key, group => group.OrderByDescending(g => g.CreatedAt).First().ChallengeId);

    public async Task<IReadOnlyList<GroupChallenge>> ListFollowedOfGroupsAsync(IReadOnlyCollection<int> groupIds, DateTimeOffset now, DateTimeOffset endedSince, CancellationToken ct) =>
        await db.Set<GroupChallenge>().AsNoTracking()
            .Where(g => groupIds.Contains(g.GroupId) && ((g.EndedAt == null && g.ExpiresAt > now) || (g.EndedAt ?? g.ExpiresAt) >= endedSince))
            .OrderByDescending(g => g.CreatedAt).ToListAsync(ct);

    public Task<GroupChallenge?> FindAsync(int challengeId, int groupId, CancellationToken ct) =>
        db.Set<GroupChallenge>().FirstOrDefaultAsync(g => g.ChallengeId == challengeId && g.GroupId == groupId, ct);
}

public sealed class EfChallengeStore(InSecondsDbContext db) : IChallengeStore
{
    // Espace du verrou consultatif des défis d'un créateur.
    private const int CreatorLockNamespace = 0x50_4C_43_52; // « PLCR »

    // Espace du verrou consultatif de l'attribution d'un code.
    private const int CodeLockNamespace = 0x50_4C_43_44; // « PLCD »

    public void Add(Challenge challenge) => db.Set<Challenge>().Add(challenge);

    public async Task NoteSilentTracksAsync(
        Guid creatorId, long playlistId, IReadOnlyCollection<long> silent, IReadOnlyCollection<long> playable, DateTimeOffset now, CancellationToken ct)
    {
        long[] silentIds = [.. silent], playableIds = [.. playable];
        var mine = db.Set<ChallengeTrack>().Where(t => db.Set<Challenge>().Any(c => c.Id == t.ChallengeId && c.CreatorId == creatorId && c.PlaylistId == playlistId));
        if (silentIds.Length > 0)
            await mine.Where(t => silentIds.Contains(t.DeezerTrackId) && t.SilentNotedAt == null).ExecuteUpdateAsync(s => s.SetProperty(t => t.SilentNotedAt, now), ct);
        if (playableIds.Length > 0)
            await mine.Where(t => playableIds.Contains(t.DeezerTrackId) && t.SilentNotedAt != null).ExecuteUpdateAsync(s => s.SetProperty(t => t.SilentNotedAt, (DateTimeOffset?)null), ct);
    }

    public async Task<IReadOnlySet<long>> SubstituteTracksAsync(int challengeId, IReadOnlyCollection<SubstitutionInfo> substitutions, CancellationToken ct)
    {
        if (substitutions.Count == 0 || await db.Set<PlaySession>().AnyAsync(s => s.ChallengeId == challengeId && s.Status == PlayStatus.Pending, ct))
            return new HashSet<long>();

        var present = await db.Set<ChallengeTrack>().Where(t => t.ChallengeId == challengeId).Select(t => t.DeezerTrackId).ToListAsync(ct);
        var presentIds = present.ToHashSet();
        var swapped = new HashSet<long>();
        foreach (var info in substitutions.Where(s => presentIds.Contains(s.OriginalDeezerTrackId) && !presentIds.Contains(s.ReplacementDeezerTrackId)))
        {
            var original = info.OriginalDeezerTrackId;
            var title = TrackTitles.CleanDisplayTitle(info.ReplacementTitle);
            // La garde « aucune partie en cours » est dans l'UPDATE même : une partie démarrée entre la vérification et l'écriture ne voit jamais son morceau changer.
            var rows = await db.Set<ChallengeTrack>()
                .Where(t => t.ChallengeId == challengeId && t.DeezerTrackId == original
                    && !db.Set<PlaySession>().Any(s => s.ChallengeId == challengeId && s.Status == PlayStatus.Pending))
                .ExecuteUpdateAsync(
                s => s.SetProperty(t => t.DeezerTrackId, info.ReplacementDeezerTrackId)
                    .SetProperty(t => t.Artist, ChallengeTrack.Cut(info.ReplacementArtist, ChallengeTrack.TextLength))
                    .SetProperty(t => t.Title, ChallengeTrack.Cut(info.ReplacementTitle, ChallengeTrack.TextLength))
                    .SetProperty(t => t.DisplayTitle, ChallengeTrack.Cut(title, ChallengeTrack.TextLength))
                    .SetProperty(t => t.CoverUrl, (string?)null)
                    .SetProperty(t => t.Substitution, (SubstitutionKind?)info.Kind)
                    .SetProperty(t => t.SubstitutedFromTrackId, t => t.SubstitutedFromTrackId ?? original)
                    .SetProperty(t => t.SilentNotedAt, (DateTimeOffset?)null), ct);
            if (rows > 0)
                swapped.Add(original);
            presentIds.Remove(original);
            presentIds.Add(info.ReplacementDeezerTrackId);
        }

        return swapped;
    }

    public async Task<IReadOnlySet<long>> RealignTracksAsync(int challengeId, IReadOnlyCollection<TrackRealignment> realignments, CancellationToken ct)
    {
        var realigned = new HashSet<long>();
        if (realignments.Count == 0 || await db.Set<PlaySession>().AnyAsync(s => s.ChallengeId == challengeId && s.Status == PlayStatus.Pending, ct))
            return realigned;

        var presentIds = (await db.Set<ChallengeTrack>().Where(t => t.ChallengeId == challengeId).Select(t => t.DeezerTrackId).ToListAsync(ct)).ToHashSet();
        foreach (var move in realignments.Where(m => presentIds.Contains(m.CurrentTrackId) && !presentIds.Contains(m.TargetTrackId)))
        {
            var title = TrackTitles.CleanDisplayTitle(move.Title);
            var back = move.Kind is null;
            // Les gardes sont dans l'UPDATE même : aucune partie en cours sur le défi, **aucune réponse déjà donnée à ce rang** (le verdict d'un joueur porte sur le morceau qu'il a entendu : sa
            // révélation ne change jamais), et seule la ligne encore posée en remplacement de cet original est touchée.
            var rows = await db.Set<ChallengeTrack>()
                .Where(t => t.ChallengeId == challengeId && t.DeezerTrackId == move.CurrentTrackId && t.SubstitutedFromTrackId == move.OriginalTrackId
                    && !db.Set<PlaySession>().Any(s => s.ChallengeId == challengeId && s.Status == PlayStatus.Pending)
                    && !db.Set<PlayAnswer>().Any(a => a.Position == t.Position && db.Set<PlaySession>().Any(s => s.Id == a.SessionId && s.ChallengeId == challengeId)))
                .ExecuteUpdateAsync(
                s => s.SetProperty(t => t.DeezerTrackId, move.TargetTrackId)
                    .SetProperty(t => t.Artist, ChallengeTrack.Cut(move.Artist, ChallengeTrack.TextLength))
                    .SetProperty(t => t.Title, ChallengeTrack.Cut(move.Title, ChallengeTrack.TextLength))
                    .SetProperty(t => t.DisplayTitle, ChallengeTrack.Cut(title, ChallengeTrack.TextLength))
                    .SetProperty(t => t.CoverUrl, (string?)null)
                    .SetProperty(t => t.Substitution, (SubstitutionKind?)move.Kind)
                    .SetProperty(t => t.SubstitutedFromTrackId, back ? null : move.OriginalTrackId)
                    .SetProperty(t => t.SilentNotedAt, (DateTimeOffset?)null), ct);
            if (rows == 0)
                continue;
            realigned.Add(move.CurrentTrackId);
            presentIds.Remove(move.CurrentTrackId);
            presentIds.Add(move.TargetTrackId);
        }

        // Les morceaux déjà chargés par cette requête (suivis par EF) sont relus **qu'une ligne ait changé ou non** : une requête simultanée a pu réaligner le défi juste avant (notre UPDATE ne trouve
        // alors plus rien), et ce défi-ci porterait encore le morceau refusé, dont les extraits seraient demandés à Deezer.
        var planned = realignments.Select(m => m.CurrentTrackId).ToHashSet();
        foreach (var entry in db.ChangeTracker.Entries<ChallengeTrack>().Where(e => e.Entity.ChallengeId == challengeId && planned.Contains(e.Entity.DeezerTrackId)).ToList())
            await entry.ReloadAsync(ct);

        return realigned;
    }

    public async Task RenamePlaylistAsync(Guid creatorId, long playlistId, string title, CancellationToken ct) =>
        await db.Set<Challenge>().Where(c => c.CreatorId == creatorId && c.PlaylistId == playlistId).ExecuteUpdateAsync(s => s.SetProperty(c => c.PlaylistTitle, title), ct);

    public Task<Challenge?> FindByCodeAsync(string code, CancellationToken ct) =>
        db.Set<Challenge>().Include(c => c.Tracks).FirstOrDefaultAsync(c => c.Code == code, ct);

    public Task<Challenge?> FindAsync(int id, CancellationToken ct) =>
        db.Set<Challenge>().Include(c => c.Tracks).FirstOrDefaultAsync(c => c.Id == id, ct);

    public Task<bool> CodeExistsAsync(string code, CancellationToken ct) => db.Set<Challenge>().AnyAsync(c => c.Code == code, ct);

    // Même technique que le compte des groupes (Social) : un verrou consultatif de transaction par créateur. hashtext donne un entier de 32 bits ; une
    // collision rarissime fait seulement attendre un instant.
    public async Task LockCreatorAsync(Guid creatorId, CancellationToken ct)
    {
        if (db.Database.CurrentTransaction is null)
            throw new InvalidOperationException("Le compte des défis d'un joueur doit tourner dans une transaction.");
        await db.Database.ExecuteSqlAsync($"SELECT pg_advisory_xact_lock({CreatorLockNamespace}, hashtext({creatorId.ToString()}))", ct);
    }

    public async Task<IReadOnlyDictionary<long, DateTimeOffset>> LastDrawnByCreatorAsync(Guid creatorId, long playlistId, CancellationToken ct)
    {
        var drawn = await db.Set<Challenge>().Where(c => c.CreatorId == creatorId && c.PlaylistId == playlistId)
            .SelectMany(c => c.Tracks.Select(t => new { t.DeezerTrackId, c.CreatedAt }))
            .GroupBy(x => x.DeezerTrackId).Select(g => new { Id = g.Key, Last = g.Max(x => x.CreatedAt) }).ToListAsync(ct);
        return drawn.ToDictionary(x => x.Id, x => x.Last);
    }

    // Au plus MaxChallengesPerPlayer défis par créateur : on les lit en une requête et on les regroupe en mémoire (le regroupement SQL du plus récent par playlist
    // n'apporterait rien à cette taille).
    public async Task<IReadOnlyList<MyPlaylistRow>> PlaylistsOfCreatorAsync(Guid creatorId, CancellationToken ct)
    {
        var challenges = await db.Set<Challenge>().AsNoTracking().Where(c => c.CreatorId == creatorId)
            .Select(c => new { c.Id, c.Code, c.PlaylistId, c.PlaylistTitle, c.PlaylistCoverUrl, c.HandMade, c.OriginReference, c.CreatedAt, c.LastPlayedAt, c.PlayableTracks, c.AnnouncedTracks })
            .ToListAsync(ct);
        // Les morceaux distincts déjà tirés par playlist : une requête de plus sur au plus MaxChallengesPerPlayer défis.
        var seen = (await db.Set<Challenge>().AsNoTracking().Where(c => c.CreatorId == creatorId)
            .SelectMany(c => c.Tracks.Select(t => new { c.PlaylistId, t.DeezerTrackId }))
            .Distinct().ToListAsync(ct))
            .GroupBy(x => x.PlaylistId).ToDictionary(g => g.Key, g => g.Count());
        // Les titres muets du défi le plus récent de chaque playlist (celui de la ligne : « Tirer 5 autres » en crée un autre, et l'alerte tombe d'elle-même).
        var latestIds = challenges.GroupBy(c => c.PlaylistId).Select(g => g.MaxBy(c => c.CreatedAt)!.Id).ToList();
        var silentByChallenge = (await db.Set<ChallengeTrack>().AsNoTracking().Where(t => latestIds.Contains(t.ChallengeId) && t.SilentNotedAt != null)
            .Select(t => t.ChallengeId).ToListAsync(ct)).GroupBy(id => id).ToDictionary(g => g.Key, g => g.Count());
        return [.. challenges.GroupBy(c => c.PlaylistId)
            .Select(g =>
            {
                var latest = g.MaxBy(c => c.CreatedAt)!;
                var activity = g.Max(c => c.LastPlayedAt ?? c.CreatedAt);
                return new MyPlaylistRow(
                    g.Key, latest.Code, latest.PlaylistTitle, latest.PlaylistCoverUrl, PlaylistKind.Of(latest.HandMade, latest.OriginReference), activity,
                    seen.GetValueOrDefault(g.Key), latest.PlayableTracks, latest.AnnouncedTracks, latest.OriginReference, silentByChallenge.GetValueOrDefault(latest.Id));
            })
            .OrderByDescending(r => r.LastActivityAt)];
    }

    public async Task<PlaylistProgress> ProgressOfCreatorAsync(Guid creatorId, long playlistId, int excludedChallengeId, CancellationToken ct)
    {
        var seen = await db.Set<Challenge>().AsNoTracking().Where(c => c.CreatorId == creatorId && c.PlaylistId == playlistId)
            .SelectMany(c => c.Tracks.Select(t => t.DeezerTrackId)).Distinct().CountAsync(ct);
        var scores = await (from s in db.Set<PlaySession>().AsNoTracking()
                            join c in db.Set<Challenge>().AsNoTracking() on s.ChallengeId equals c.Id
                            where c.CreatorId == creatorId && c.PlaylistId == playlistId && c.Id != excludedChallengeId && s.PlayerId == creatorId && s.Status == PlayStatus.Completed
                            select s.TotalScore).ToListAsync(ct);
        return new PlaylistProgress(seen, scores.Count == 0 ? null : scores.Max());
    }

    public Task<int> CountByCreatorAsync(Guid creatorId, CancellationToken ct) => db.Set<Challenge>().CountAsync(c => c.CreatorId == creatorId, ct);

    public async Task LockCodeAllocationAsync(CancellationToken ct)
    {
        if (db.Database.CurrentTransaction is null)
            throw new InvalidOperationException("L'attribution d'un code de défi doit tourner dans une transaction.");
        await db.Database.ExecuteSqlAsync($"SELECT pg_advisory_xact_lock({CodeLockNamespace}, 0)", ct);
    }

    public Task<int> DeleteUnplayedSinceAsync(DateTimeOffset cutoff, CancellationToken ct) =>
        db.Set<Challenge>().Where(c => (c.LastPlayedAt ?? c.CreatedAt) < cutoff).ExecuteDeleteAsync(ct);

    public async Task<DeletionImpact> DeletionImpactAsync(Guid creatorId, long playlistId, DateTimeOffset now, CancellationToken ct)
    {
        var challengeIds = db.Set<Challenge>().AsNoTracking().Where(c => c.CreatorId == creatorId && c.PlaylistId == playlistId).Select(c => c.Id);
        // Les parties des autres joueurs, par défi : le nombre de défis joués par des amis et le total de leurs parties.
        var friendSessions = await db.Set<PlaySession>().AsNoTracking()
            .Where(s => challengeIds.Contains(s.ChallengeId) && s.PlayerId != creatorId)
            .GroupBy(s => s.ChallengeId).Select(g => g.Count()).ToListAsync(ct);
        var groups = await db.Set<GroupChallenge>().AsNoTracking().CountAsync(g => challengeIds.Contains(g.ChallengeId) && g.EndedAt == null && g.ExpiresAt > now, ct);
        return new DeletionImpact(friendSessions.Count, groups, friendSessions.Sum());
    }

    // Les morceaux, les parties (les siennes et celles des amis) et les défis de groupe partent en cascade.
    public Task<int> DeleteOfCreatorAsync(Guid creatorId, long playlistId, CancellationToken ct) =>
        db.Set<Challenge>().Where(c => c.CreatorId == creatorId && c.PlaylistId == playlistId).ExecuteDeleteAsync(ct);
}

public sealed class EfPlaylistSourceStore(InSecondsDbContext db) : IPlaylistSourceStore
{
    public async Task<IReadOnlyDictionary<long, PlaylistSourceInfo>> FindAsync(IReadOnlyCollection<long> playlistIds, CancellationToken ct) =>
        await db.Set<PlaylistSource>().AsNoTracking().Where(s => playlistIds.Contains(s.PlaylistId))
            .Select(s => new PlaylistSourceInfo(s.PlaylistId, s.AnnouncedTracks, s.CheckedAt, s.Gone, s.Checksum, s.PlayableTracks, s.SilentTracks, s.UnchangedStreak, s.NextCheckAt))
            .ToDictionaryAsync(s => s.PlaylistId, ct);

    // Une ligne neuve (lue chez Deezer à l'instant, puisque personne ne l'avait lue) ; une ligne qui existe ne bouge pas, ni sa date ni sa taille : une lecture servie par le cache
    // peut dater, la vérification seule dit l'état chez Deezer. Les valeurs déjà connues mais encore vides (ligne créée par une réservation) sont complétées.
    public Task RecordCountsAsync(long playlistId, int playableTracks, int silentTracks, CancellationToken ct) =>
        db.Database.ExecuteSqlAsync($"""
            UPDATE playlists.playlist_sources SET playable_tracks = {playableTracks}, silent_tracks = {silentTracks} WHERE playlist_id = {playlistId}
            """, ct);

    public Task RecordReadAsync(long playlistId, int announcedTracks, string? checksum, int? playableTracks, int? silentTracks, DateTimeOffset now, DateTimeOffset nextCheckAt, CancellationToken ct) =>
        db.Database.ExecuteSqlAsync($"""
            INSERT INTO playlists.playlist_sources (playlist_id, announced_tracks, checksum, playable_tracks, silent_tracks, checked_at, next_check_at)
            VALUES ({playlistId}, {announcedTracks}, {checksum}, {playableTracks}, {silentTracks}, {now}, {nextCheckAt})
            ON CONFLICT (playlist_id) DO UPDATE
            SET announced_tracks = COALESCE(playlist_sources.announced_tracks, EXCLUDED.announced_tracks), checksum = COALESCE(playlist_sources.checksum, EXCLUDED.checksum),
                playable_tracks = COALESCE(playlist_sources.playable_tracks, EXCLUDED.playable_tracks), silent_tracks = COALESCE(playlist_sources.silent_tracks, EXCLUDED.silent_tracks),
                deleted_at = NULL, title = NULL, service = NULL
            """, ct);

    public Task RecordUnavailableAsync(long playlistId, DateTimeOffset retryAt, CancellationToken ct) =>
        db.Database.ExecuteSqlAsync($"""
            UPDATE playlists.playlist_sources SET next_check_at = {retryAt}, refresh_claimed_at = NULL WHERE playlist_id = {playlistId}
            """, ct);

    public Task RecordCheckAsync(long playlistId, int? announcedTracks, string? checksum, DateTimeOffset now, int unchangedStreak, DateTimeOffset nextCheckAt, CancellationToken ct) =>
        db.Database.ExecuteSqlAsync($"""
            UPDATE playlists.playlist_sources
            SET announced_tracks = COALESCE({announcedTracks}, announced_tracks), checksum = COALESCE({checksum}, checksum), checked_at = {now},
                gone = {announcedTracks is null}, refresh_claimed_at = NULL, unchanged_streak = {unchangedStreak}, next_check_at = {nextCheckAt}
            WHERE playlist_id = {playlistId}
            """, ct);

    public async Task<IReadOnlyList<long>> ClaimStaleAsync(
        IReadOnlyCollection<long> playlistIds, DateTimeOffset staleBefore, DateTimeOffset now, int max, CancellationToken ct)
    {
        if (playlistIds.Count == 0 || max <= 0)
            return [];
        var ids = playlistIds.ToArray();
        // Une playlist jamais vue reçoit sa ligne (jamais vérifiée : checked_at à l'origine des temps), puis les plus anciennes sont réservées d'un coup ;
        // SKIP LOCKED : une ouverture simultanée ne prend pas ce qu'une autre est en train de réserver.
        await db.Database.ExecuteSqlAsync($"""
            INSERT INTO playlists.playlist_sources (playlist_id)
            SELECT unnest({ids}::bigint[])
            ON CONFLICT (playlist_id) DO UPDATE SET deleted_at = NULL, title = NULL, service = NULL WHERE playlist_sources.deleted_at IS NOT NULL
            """, ct);
        return await db.Database.SqlQuery<long>($"""
            WITH picked AS (
                SELECT playlist_id FROM playlists.playlist_sources
                WHERE playlist_id = ANY({ids}) AND (next_check_at IS NULL OR next_check_at <= {now}) AND (refresh_claimed_at IS NULL OR refresh_claimed_at < {staleBefore})
                ORDER BY COALESCE(next_check_at, checked_at) LIMIT {max} FOR UPDATE SKIP LOCKED)
            UPDATE playlists.playlist_sources s SET refresh_claimed_at = {now}
            FROM picked WHERE s.playlist_id = picked.playlist_id
            RETURNING s.playlist_id AS "Value"
            """).ToListAsync(ct);
    }

    public async Task<bool> ForceClaimAsync(long playlistId, DateTimeOffset now, DateTimeOffset notAfter, CancellationToken ct)
    {
        await db.Database.ExecuteSqlAsync($"""
            INSERT INTO playlists.playlist_sources (playlist_id) VALUES ({playlistId})
            ON CONFLICT (playlist_id) DO UPDATE SET deleted_at = NULL, title = NULL, service = NULL WHERE playlist_sources.deleted_at IS NOT NULL
            """, ct);
        var claimed = await db.Database.ExecuteSqlAsync($"""
            UPDATE playlists.playlist_sources SET refresh_claimed_at = {now}
            WHERE playlist_id = {playlistId} AND checked_at <= {notAfter} AND (refresh_claimed_at IS NULL OR refresh_claimed_at <= {notAfter})
            """, ct);
        return claimed > 0;
    }

    public Task<int> DeleteOrphansAsync(CancellationToken ct) =>
        db.Set<PlaylistSource>().Where(s => s.DeletedAt == null && !db.Set<Challenge>().Any(c => c.PlaylistId == s.PlaylistId)).ExecuteDeleteAsync(ct);

    public Task MarkDeletedAsync(long playlistId, string title, PlaylistService service, DateTimeOffset now, CancellationToken ct) =>
        db.Database.ExecuteSqlAsync($"""
            UPDATE playlists.playlist_sources SET title = {title}, service = {(int)service}, deleted_at = {now}
            WHERE playlist_id = {playlistId} AND NOT EXISTS (SELECT 1 FROM playlists.playlist_challenges c WHERE c.playlist_id = {playlistId})
            """, ct);

    public async Task<IReadOnlyList<DeletedPlaylistInfo>> ListDeletedAsync(CancellationToken ct) =>
        [.. (await db.Set<PlaylistSource>().AsNoTracking()
            .Where(s => s.DeletedAt != null && !db.Set<Challenge>().Any(c => c.PlaylistId == s.PlaylistId))
            .OrderByDescending(s => s.DeletedAt).ThenBy(s => s.PlaylistId)
            .ToListAsync(ct))
            .Select(s => new DeletedPlaylistInfo(s.PlaylistId, s.Title, PlaylistKind.Of(ServiceOf(s)), s.DeletedAt!.Value, s.AnnouncedTracks, s.PlayableTracks, s.SilentTracks))];

    // Sans service (supprimée par l'API d'avant la colonne, pendant un déploiement ou après un retour arrière) : le signe de l'identifiant le dit, comme avant.
    private static PlaylistService ServiceOf(PlaylistSource source) => source.Service ?? (source.PlaylistId < 0 ? PlaylistService.Spotify : PlaylistService.Deezer);

    // La ligne et son journal partent ensemble (dans la transaction de l'appelant) ; un défi qui s'en sert de nouveau n'est jamais touché.
    public async Task<bool> DeleteDeletedAsync(long playlistId, CancellationToken ct)
    {
        var removed = await db.Set<PlaylistSource>()
            .Where(s => s.PlaylistId == playlistId && s.DeletedAt != null && !db.Set<Challenge>().Any(c => c.PlaylistId == s.PlaylistId)).ExecuteDeleteAsync(ct);
        if (removed == 0)
            return false;
        await db.Set<RefreshRun>().Where(r => r.PlaylistId == playlistId).ExecuteDeleteAsync(ct);
        return true;
    }

    public async Task<int> PurgeDeletedBeforeAsync(DateTimeOffset before, CancellationToken ct)
    {
        var ids = await db.Set<PlaylistSource>().AsNoTracking()
            .Where(s => s.DeletedAt != null && s.DeletedAt < before && !db.Set<Challenge>().Any(c => c.PlaylistId == s.PlaylistId))
            .Select(s => s.PlaylistId).ToListAsync(ct);
        if (ids.Count == 0)
            return 0;
        await db.Set<RefreshRun>().Where(r => ids.Contains(r.PlaylistId)).ExecuteDeleteAsync(ct);
        return await db.Set<PlaylistSource>().Where(s => ids.Contains(s.PlaylistId) && s.DeletedAt != null).ExecuteDeleteAsync(ct);
    }
}

public sealed class EfRefreshJournal(InSecondsDbContext db) : IRefreshJournal
{
    public async Task RecordAsync(RefreshRunEntry entry, CancellationToken ct)
    {
        if (entry.Changes.Count == 0)
        {
            await db.Database.ExecuteSqlAsync($"""
                INSERT INTO playlists.refresh_runs (playlist_id, scope, at, forced, gone, announced_before, announced_after, playable_before, playable_after, silent_before, silent_after)
                VALUES ({entry.PlaylistId}, {(short)entry.Scope}, {entry.At}, {entry.Forced}, {entry.Gone}, {entry.AnnouncedBefore}, {entry.AnnouncedAfter}, {entry.PlayableBefore},
                    {entry.PlayableAfter}, {entry.SilentBefore}, {entry.SilentAfter})
                """, ct);
            return;
        }

        var ids = entry.Changes.Select(c => c.DeezerTrackId).ToArray();
        var artists = entry.Changes.Select(c => Truncate(c.Artist)).ToArray();
        var titles = entry.Changes.Select(c => Truncate(c.Title)).ToArray();
        var kinds = entry.Changes.Select(c => (short)c.Kind).ToArray();
        var newArtists = entry.Changes.Select(c => c.ReplacementArtist is { } a ? Truncate(a) : null).ToArray();
        var newTitles = entry.Changes.Select(c => c.ReplacementTitle is { } t ? Truncate(t) : null).ToArray();
        // Une seule requête : la ligne et ses changements entrent ensemble ou pas du tout.
        await db.Database.ExecuteSqlAsync($"""
            WITH run AS (
                INSERT INTO playlists.refresh_runs (playlist_id, scope, at, forced, gone, announced_before, announced_after, playable_before, playable_after, silent_before, silent_after)
                VALUES ({entry.PlaylistId}, {(short)entry.Scope}, {entry.At}, {entry.Forced}, {entry.Gone}, {entry.AnnouncedBefore}, {entry.AnnouncedAfter}, {entry.PlayableBefore},
                    {entry.PlayableAfter}, {entry.SilentBefore}, {entry.SilentAfter})
                RETURNING id)
            INSERT INTO playlists.refresh_run_changes (run_id, deezer_track_id, artist, title, kind, replacement_artist, replacement_title)
            SELECT run.id, t.id, t.artist, t.title, t.kind, t.new_artist, t.new_title
            FROM run CROSS JOIN unnest({ids}::bigint[], {artists}::text[], {titles}::text[], {kinds}::smallint[], {newArtists}::text[], {newTitles}::text[])
                AS t(id, artist, title, kind, new_artist, new_title)
            """, ct);
    }

    private static string Truncate(string text) => text.Length <= PoolAddition.TextLength ? text : text[..PoolAddition.TextLength];

    // Une playlist supprimée par son dernier créateur garde son journal pour l'admin (jusqu'à sa suppression ou sa purge) ; au-delà de la durée de conservation, tout part.
    public Task<int> PurgeAsync(DateTimeOffset before, CancellationToken ct) =>
        db.Set<RefreshRun>().Where(r => r.At < before
            || (!db.Set<Challenge>().Any(c => c.PlaylistId == r.PlaylistId) && !db.Set<PlaylistSource>().Any(s => s.PlaylistId == r.PlaylistId && s.DeletedAt != null))).ExecuteDeleteAsync(ct);

    public Task DeleteOfPlaylistAsync(long playlistId, CancellationToken ct) =>
        db.Set<RefreshRun>().Where(r => r.PlaylistId == playlistId).ExecuteDeleteAsync(ct);
}

public sealed class EfPoolAdditionStore(InSecondsDbContext db) : IPoolAdditionStore
{
    // Espace du verrou consultatif des ajouts d'un créateur sur une playlist.
    private const int PoolAdditionLockNamespace = 0x50_4C_50_41; // « PLPA »

    public async Task<IReadOnlyList<PoolAddition>> ListAsync(Guid creatorId, long playlistId, CancellationToken ct) =>
        await db.Set<PoolAddition>().AsNoTracking().Where(a => a.CreatorId == creatorId && a.PlaylistId == playlistId).OrderBy(a => a.AddedAt).ToListAsync(ct);

    // Un verrou par (créateur, playlist) : hashtext donne un entier de 32 bits ; une collision rarissime fait seulement attendre un instant.
    public async Task LockAsync(Guid creatorId, long playlistId, CancellationToken ct)
    {
        if (db.Database.CurrentTransaction is null)
            throw new InvalidOperationException("Les ajouts d'un créateur doivent tourner dans une transaction.");
        var key = $"{creatorId}:{playlistId}";
        await db.Database.ExecuteSqlAsync($"SELECT pg_advisory_xact_lock({PoolAdditionLockNamespace}, hashtext({key}))", ct);
    }

    public void Add(PoolAddition addition) => db.Set<PoolAddition>().Add(addition);

    public async Task<IReadOnlyDictionary<long, PoolCounts>> CountByPlaylistAsync(Guid creatorId, CancellationToken ct) =>
        await db.Set<PoolAddition>().AsNoTracking().Where(a => a.CreatorId == creatorId)
            .GroupBy(a => a.PlaylistId)
            .Select(g => new { PlaylistId = g.Key, Playable = g.Count(a => a.PreviewState != PreviewState.Silent), Silent = g.Count(a => a.PreviewState == PreviewState.Silent) })
            .ToDictionaryAsync(x => x.PlaylistId, x => new PoolCounts(x.Playable, x.Silent), ct);

    public async Task<IReadOnlyDictionary<long, PoolMembers>> ListPoolsWithSilentAsync(Guid creatorId, CancellationToken ct)
    {
        var rows = await db.Set<PoolAddition>().AsNoTracking()
            .Where(a => a.CreatorId == creatorId
                && db.Set<PoolAddition>().Any(s => s.CreatorId == creatorId && s.PlaylistId == a.PlaylistId && s.PreviewState == PreviewState.Silent))
            .Select(a => new { a.PlaylistId, a.DeezerTrackId, Silent = a.PreviewState == PreviewState.Silent })
            .ToListAsync(ct);
        return rows.GroupBy(r => r.PlaylistId).ToDictionary(
            g => g.Key, g => new PoolMembers([.. g.Where(r => !r.Silent).Select(r => r.DeezerTrackId)], [.. g.Where(r => r.Silent).Select(r => r.DeezerTrackId)]));
    }

    // Une seule instruction : les morceaux jamais vérifiés ou vérifiés avant la limite sont réservés d'un coup (FOR UPDATE SKIP LOCKED : une autre ouverture ne les prend pas).
    public async Task<IReadOnlyList<long>> ClaimPreviewChecksAsync(Guid creatorId, long playlistId, DateTimeOffset staleBefore, DateTimeOffset now, CancellationToken ct) =>
        await db.Database.SqlQuery<long>($"""
            WITH picked AS (
                SELECT creator_id, playlist_id, deezer_track_id FROM playlists.playlist_pool_additions
                WHERE creator_id = {creatorId} AND playlist_id = {playlistId} AND (preview_checked_at IS NULL OR preview_checked_at < {staleBefore})
                FOR UPDATE SKIP LOCKED)
            UPDATE playlists.playlist_pool_additions a SET preview_checked_at = {now}
            FROM picked WHERE a.creator_id = picked.creator_id AND a.playlist_id = picked.playlist_id AND a.deezer_track_id = picked.deezer_track_id
            RETURNING a.deezer_track_id AS "Value"
            """).ToListAsync(ct);

    public async Task RecordPreviewStatesAsync(
        Guid creatorId, long playlistId, IReadOnlyCollection<long> playable, IReadOnlyCollection<long> silent, IReadOnlyCollection<long> unanswered,
        DateTimeOffset now, DateTimeOffset retryAt, CancellationToken ct)
    {
        long[] playableIds = [.. playable], silentIds = [.. silent], unansweredIds = [.. unanswered];
        // Un titre redevenu jouable revient : l'état se remplace dans les deux sens. Pas de réponse : l'état ne bouge pas, seule la date est reportée.
        await db.Database.ExecuteSqlAsync($"""
            UPDATE playlists.playlist_pool_additions
            SET preview_state = CASE WHEN deezer_track_id = ANY({playableIds}) THEN {(short)PreviewState.Playable} ELSE {(short)PreviewState.Silent} END,
                preview_checked_at = {now}
            WHERE creator_id = {creatorId} AND playlist_id = {playlistId} AND (deezer_track_id = ANY({playableIds}) OR deezer_track_id = ANY({silentIds}))
            """, ct);
        if (unansweredIds.Length > 0)
        {
            await db.Database.ExecuteSqlAsync($"""
                UPDATE playlists.playlist_pool_additions SET preview_checked_at = {retryAt}
                WHERE creator_id = {creatorId} AND playlist_id = {playlistId} AND deezer_track_id = ANY({unansweredIds})
                """, ct);
        }
    }

    public async Task DeleteExceptAsync(Guid creatorId, long playlistId, IReadOnlyCollection<long> keep, CancellationToken ct)
    {
        long[] keepIds = [.. keep];
        await db.Set<PoolAddition>().Where(a => a.CreatorId == creatorId && a.PlaylistId == playlistId && !keepIds.Contains(a.DeezerTrackId)).ExecuteDeleteAsync(ct);
    }

    public Task MarkSilentAsync(Guid creatorId, long playlistId, IReadOnlyCollection<long> deezerTrackIds, DateTimeOffset now, CancellationToken ct)
    {
        long[] ids = [.. deezerTrackIds];
        return db.Database.ExecuteSqlAsync($"""
            UPDATE playlists.playlist_pool_additions SET preview_state = {(short)PreviewState.Silent}, preview_checked_at = {now}
            WHERE creator_id = {creatorId} AND playlist_id = {playlistId} AND deezer_track_id = ANY({ids})
            """, ct);
    }

    public Task DeleteOfCreatorAsync(Guid creatorId, long playlistId, CancellationToken ct) =>
        db.Set<PoolAddition>().Where(a => a.CreatorId == creatorId && a.PlaylistId == playlistId).ExecuteDeleteAsync(ct);

    public Task<int> DeleteOrphansAsync(CancellationToken ct) =>
        db.Set<PoolAddition>().Where(a => !db.Set<Challenge>().Any(c => c.CreatorId == a.CreatorId && c.PlaylistId == a.PlaylistId)).ExecuteDeleteAsync(ct);
}

/// <summary>Les lectures du jeu par le lien : le score à battre et la place d'une partie. Des nombres calculés par la base à chaque appel, jamais un joueur.</summary>
public sealed class EfPlaylistPlayQueries(InSecondsDbContext db) : IPlaylistPlayQueries
{
    public async Task<LinkStanding> StandingAsync(int challengeId, int sessionId, int score, CancellationToken ct)
    {
        var others = db.Set<PlaySession>().AsNoTracking().Where(s => s.ChallengeId == challengeId && s.Status == PlayStatus.Completed && s.Id != sessionId);
        var better = await others.CountAsync(s => s.TotalScore > score, ct);
        var total = await others.CountAsync(ct);
        return new LinkStanding(better + 1, total + 1);
    }

    public async Task<int?> CreatorScoreAsync(int challengeId, Guid creatorId, CancellationToken ct) =>
        await db.Set<PlaySession>().AsNoTracking()
            .Where(s => s.ChallengeId == challengeId && s.PlayerId == creatorId && s.Status == PlayStatus.Completed)
            .Select(s => (int?)s.TotalScore).FirstOrDefaultAsync(ct);

    public async Task<IReadOnlyDictionary<Guid, int>> FinishedScoresAsync(int challengeId, IReadOnlyCollection<Guid> playerIds, DateTimeOffset? until, CancellationToken ct) =>
        await db.Set<PlaySession>().AsNoTracking()
            .Where(s => s.ChallengeId == challengeId && s.Status == PlayStatus.Completed && playerIds.Contains(s.PlayerId) && (until == null || s.EndedAt <= until))
            .ToDictionaryAsync(s => s.PlayerId, s => s.TotalScore, ct);
}

public sealed class EfPlaySessionStore(InSecondsDbContext db) : IPlaySessionStore
{
    // Espace du verrou consultatif du démarrage d'une partie.
    private const int StartLockNamespace = 0x50_4C_53_54; // « PLST »

    public async ValueTask AddAsync(PlaySession session, CancellationToken ct) => await db.AddAsync(session, ct);

    public Task<PlaySession?> FindAsync(Guid playerId, int challengeId, CancellationToken ct) =>
        db.Set<PlaySession>().Include(s => s.Answers).FirstOrDefaultAsync(s => s.PlayerId == playerId && s.ChallengeId == challengeId, ct);

    public async Task<PlaySession?> FindForUpdateAsync(int sessionId, Guid playerId, CancellationToken ct)
    {
        RequireTransaction("La lecture d'une partie à modifier");
        // FOR UPDATE doit rester à la fin de la requête : pas de composition (Include) derrière FromSql. Les réponses se chargent à part.
        var session = (await db.Set<PlaySession>()
                .FromSql($"SELECT * FROM playlists.play_sessions WHERE id = {sessionId} AND player_id = {playerId} FOR UPDATE")
                .ToListAsync(ct))
            .SingleOrDefault();
        if (session is not null)
            await db.Set<PlayAnswer>().Where(a => a.SessionId == sessionId).LoadAsync(ct);
        return session;
    }

    public async Task LockPlayerStartAsync(Guid playerId, CancellationToken ct)
    {
        RequireTransaction("Le démarrage d'une partie");
        await db.Database.ExecuteSqlAsync($"SELECT pg_advisory_xact_lock({StartLockNamespace}, hashtext({playerId.ToString()}))", ct);
    }

    private void RequireTransaction(string what)
    {
        if (db.Database.CurrentTransaction is null)
            throw new InvalidOperationException($"{what} doit tourner dans une transaction.");
    }
}

/// <summary>
/// La copie et l'effacement des défis créés par un joueur (ses droits RGPD) : Playlists est un contributeur de Players, comme les autres modes.
/// Enregistré par <c>ApiComposition.AddPlayerDataContributors</c>. Effacer un compte supprime ses défis : leur lien cesse de marcher pour ceux qui l'avaient.
/// </summary>
public sealed class PlaylistsPlayerData(InSecondsDbContext db) : IPlayerDataContributor
{
    public string Module => "playlists";

    public async Task<object> ExportAsync(Guid playerId, CancellationToken ct)
    {
        var challenges = await db.Set<Challenge>().AsNoTracking()
            .Where(c => c.CreatorId == playerId)
            .Include(c => c.Tracks)
            .OrderBy(c => c.CreatedAt).ThenBy(c => c.Id)
            .AsSplitQuery()
            .ToListAsync(ct);
        // Les parties du joueur sur n'importe quel défi : le lien (le code lui a été donné), jamais ce que les autres ont joué.
        var sessions = await (
                from s in db.Set<PlaySession>().AsNoTracking().Include(s => s.Answers)
                join c in db.Set<Challenge>() on s.ChallengeId equals c.Id
                where s.PlayerId == playerId
                orderby s.StartedAt, s.Id
                select new { Session = s, c.Code })
            .AsSplitQuery()
            .ToListAsync(ct);
        var additions = await db.Set<PoolAddition>().AsNoTracking().Where(a => a.CreatorId == playerId).OrderBy(a => a.AddedAt).ToListAsync(ct);
        var imports = await db.Set<PlaylistImport>().AsNoTracking().Where(i => i.CreatorId == playerId).OrderBy(i => i.CreatedAt).ToListAsync(ct);
        return new PlaylistsDataExport(
            [.. challenges.Select(c => new PlaylistChallengeExport(
                c.Code, c.PlaylistTitle, c.OriginReference, c.CreatedAt, c.LastPlayedAt,
                [.. c.Tracks.OrderBy(t => t.Position).Select(t => new PlaylistTrackExport(t.Position, t.Artist, t.Title))]))],
            [.. sessions.Select(x => new PlaySessionExport(
                x.Code, x.Session.Status == PlayStatus.Completed, x.Session.Status == PlayStatus.Abandoned, x.Session.StartedAt, x.Session.EndedAt, x.Session.TotalScore,
                [.. x.Session.Answers.OrderBy(a => a.Position).Select(a => new PlayAnswerExport(
                    a.Position, a.ArtistCorrect, a.TitleCorrect, a.Score, a.ListenedSeconds, a.HintLevel, a.AnsweredAt))]))],
            [.. additions.Select(a => new PlaylistAdditionExport(a.Artist, a.Title, a.AddedAt))],
            [.. imports.Select(i => new PlaylistImportExport(i.Title, i.Link, i.CreatedAt))]);
    }

    // Exécuté tout de suite, dans la transaction de l'appelant (pas de SaveChanges : la ligne du joueur part juste après). Les morceaux partent avec leur
    // défi (suppression en cascade).
    public async Task<int> DeleteAsync(Guid playerId, CancellationToken ct)
    {
        // Les morceaux qu'il a ajoutés à la main, puis ses parties (les réponses partent en cascade), puis ses défis : les parties des autres sur ces défis partent avec eux.
        // Le journal des vérifications de ses playlists à la main : leur liste est un goût personnel, elle part avec lui sans attendre la purge.
        await db.Set<RefreshRun>().Where(r => db.Set<Challenge>().Any(c => c.CreatorId == playerId && c.HandMade && c.PlaylistId == r.PlaylistId)).ExecuteDeleteAsync(ct);
        await db.Set<PoolAddition>().Where(a => a.CreatorId == playerId).ExecuteDeleteAsync(ct);
        await db.Set<PlaylistImport>().Where(i => i.CreatorId == playerId).ExecuteDeleteAsync(ct);
        var sessions = await db.Set<PlaySession>().Where(s => s.PlayerId == playerId).ExecuteDeleteAsync(ct);
        await db.Set<Challenge>().Where(c => c.CreatorId == playerId).ExecuteDeleteAsync(ct);
        return sessions;
    }
}
