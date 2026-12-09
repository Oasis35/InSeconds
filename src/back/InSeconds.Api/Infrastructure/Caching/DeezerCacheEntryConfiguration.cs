using InSeconds.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace InSeconds.Api.Infrastructure.Caching;

internal sealed class DeezerCacheEntryConfiguration : IEntityTypeConfiguration<DeezerCacheEntry>
{
    public void Configure(EntityTypeBuilder<DeezerCacheEntry> builder)
    {
        builder.ToTable("deezer_cache", DbSchemas.Infra);
        builder.HasKey(e => e.Key);
        builder.Property(e => e.Key).HasMaxLength(200);
        builder.Property(e => e.Value).HasColumnType("jsonb");
    }
}
