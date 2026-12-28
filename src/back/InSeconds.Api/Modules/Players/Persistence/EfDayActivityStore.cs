using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Players.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace InSeconds.Api.Modules.Players.Persistence;

internal sealed class DayActivityConfiguration : IEntityTypeConfiguration<DayActivity>
{
    public void Configure(EntityTypeBuilder<DayActivity> builder)
    {
        builder.ToTable("day_activity", DbSchemas.Players);
        builder.HasKey(a => a.Date);
    }
}

public sealed class EfDayActivityStore(InSecondsDbContext db) : IDayActivityStore
{
    public Task<DateOnly?> FindLastDayAsync(CancellationToken ct) => db.Set<DayActivity>().MaxAsync(a => (DateOnly?)a.Date, ct);

    public Task<int?> FindPlayersAsync(DateOnly day, CancellationToken ct) => db.Set<DayActivity>().Where(a => a.Date == day).Select(a => (int?)a.Players).FirstOrDefaultAsync(ct);

    public void Add(IReadOnlyCollection<DayActivity> days) => db.Set<DayActivity>().AddRange(days);
}
