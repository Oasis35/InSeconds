using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Notifications.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace InSeconds.Api.Modules.Notifications.Persistence;

internal sealed class PushSubscriptionConfiguration : IEntityTypeConfiguration<PushSubscription>
{
    /// <summary>Index uniques, reconnus dans l'erreur d'unicité par <see cref="SubscriptionConflictExceptionHandler"/>.</summary>
    public const string EndpointIndex = "ix_subscriptions_endpoint";

    public const string DeviceIndex = "ix_subscriptions_device_session_id";

    public void Configure(EntityTypeBuilder<PushSubscription> builder)
    {
        builder.ToTable("subscriptions", DbSchemas.Notifications);
        builder.HasKey(s => s.Id);
        builder.Property(s => s.Endpoint).HasMaxLength(PushSubscription.EndpointMaxLength);
        builder.Property(s => s.P256dh).HasMaxLength(100);
        builder.Property(s => s.Auth).HasMaxLength(100);
        builder.Property(s => s.Language).HasMaxLength(PushSubscription.LanguageMaxLength);
        // Players déclaré par le nom du type (aucune navigation entre modules). La purge d'un appareil emporte son abonnement.
        builder.HasOne("InSeconds.Api.Modules.Players.Domain.Player", navigationName: null).WithMany()
            .HasForeignKey(nameof(PushSubscription.PlayerId)).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne("InSeconds.Api.Modules.Players.Domain.DeviceSession", navigationName: null).WithMany()
            .HasForeignKey(nameof(PushSubscription.DeviceSessionId)).OnDelete(DeleteBehavior.Cascade);
        builder.HasIndex(s => s.PlayerId);
        builder.HasIndex(s => s.DeviceSessionId).IsUnique().HasDatabaseName(DeviceIndex);
        builder.HasIndex(s => s.Endpoint).IsUnique().HasDatabaseName(EndpointIndex);
    }
}

internal sealed class VapidKeyPairConfiguration : IEntityTypeConfiguration<VapidKeyPair>
{
    public void Configure(EntityTypeBuilder<VapidKeyPair> builder)
    {
        builder.ToTable("vapid_keys", DbSchemas.Notifications, table => table.HasCheckConstraint("ck_vapid_keys_single", $"id = {VapidKeyPair.SingleId}"));
        builder.HasKey(k => k.Id);
        builder.Property(k => k.Id).ValueGeneratedNever();
        builder.Property(k => k.PublicKey).HasMaxLength(100);
    }
}
