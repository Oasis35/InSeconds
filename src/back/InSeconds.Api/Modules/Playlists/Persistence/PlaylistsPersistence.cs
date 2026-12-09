using InSeconds.Api.Infrastructure.Persistence;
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
        // Pour compter les défis d'un joueur et retrouver ceux à effacer avec lui.
        builder.HasIndex(c => c.CreatorId);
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
        builder.ToTable("playlist_challenge_tracks", DbSchemas.Playlists);
        builder.HasKey(t => new { t.ChallengeId, t.Position });
        builder.Property(t => t.Artist).HasMaxLength(ChallengeTrack.TextLength).IsRequired();
        builder.Property(t => t.Title).HasMaxLength(ChallengeTrack.TextLength).IsRequired();
        builder.Property(t => t.DisplayTitle).HasMaxLength(ChallengeTrack.TextLength).IsRequired();
        builder.Property(t => t.CoverUrl).HasMaxLength(ChallengeTrack.CoverUrlLength);
    }
}

// Implémentations publiques : Wolverine construit lui-même les dépendances des endpoints (code généré), et refuse une implémentation interne.

public sealed class EfChallengeStore(InSecondsDbContext db) : IChallengeStore
{
    // Espace du verrou consultatif des défis d'un créateur.
    private const int CreatorLockNamespace = 0x50_4C_43_52; // « PLCR »

    public void Add(Challenge challenge) => db.Set<Challenge>().Add(challenge);

    public Task<Challenge?> FindByCodeAsync(string code, CancellationToken ct) =>
        db.Set<Challenge>().Include(c => c.Tracks).FirstOrDefaultAsync(c => c.Code == code, ct);

    public Task<bool> CodeExistsAsync(string code, CancellationToken ct) => db.Set<Challenge>().AnyAsync(c => c.Code == code, ct);

    // Même technique que le compte des groupes (Social) : un verrou consultatif de transaction par créateur. hashtext donne un entier de 32 bits ; une
    // collision rarissime fait seulement attendre un instant.
    public async Task LockCreatorAsync(Guid creatorId, CancellationToken ct)
    {
        if (db.Database.CurrentTransaction is null)
            throw new InvalidOperationException("Le compte des défis d'un joueur doit tourner dans une transaction.");
        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock({CreatorLockNamespace}, hashtext({creatorId.ToString()}))", ct);
    }

    public Task<int> CountByCreatorAsync(Guid creatorId, CancellationToken ct) => db.Set<Challenge>().CountAsync(c => c.CreatorId == creatorId, ct);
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
        return new PlaylistsDataExport([.. challenges.Select(c => new PlaylistChallengeExport(
            c.Code, c.PlaylistTitle, c.CreatedAt, c.LastPlayedAt,
            [.. c.Tracks.OrderBy(t => t.Position).Select(t => new PlaylistTrackExport(t.Position, t.Artist, t.Title))]))]);
    }

    // Exécuté tout de suite, dans la transaction de l'appelant (pas de SaveChanges : la ligne du joueur part juste après). Les morceaux partent avec leur
    // défi (suppression en cascade).
    public async Task<int> DeleteAsync(Guid playerId, CancellationToken ct)
    {
        await db.Set<Challenge>().Where(c => c.CreatorId == playerId).ExecuteDeleteAsync(ct);
        // Aucune « partie » ici : le compte rendu de l'effacement ne compte que les parties de jeu.
        return 0;
    }
}
