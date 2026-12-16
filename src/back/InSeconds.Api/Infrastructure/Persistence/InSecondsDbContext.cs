using InSeconds.Api.Infrastructure.Settings;
using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Microsoft.EntityFrameworkCore.Metadata.Conventions;
using Wolverine.EntityFrameworkCore;

namespace InSeconds.Api.Infrastructure.Persistence;

/// <summary>
/// Le seul DbContext de l'API. Chaque module y apporte ses configurations
/// (<c>IEntityTypeConfiguration</c>), rangées dans son propre schéma.
/// </summary>
public sealed class InSecondsDbContext(DbContextOptions<InSecondsDbContext> options) : DbContext(options), IDataProtectionKeyContext
{
    public DbSet<Setting> Settings => Set<Setting>();

    /// <summary>Clés Data Protection (chiffrement du cookie), lues et écrites par Data Protection lui-même.</summary>
    public DbSet<DataProtectionKey> DataProtectionKeys => Set<DataProtectionKey>();

    private static bool IsModule(Type configuration, string module) =>
        configuration.Namespace is { } ns && ns.Contains($".Modules.{module}.", StringComparison.Ordinal);

    protected override void ConfigureConventions(ModelConfigurationBuilder configurationBuilder) =>
        configurationBuilder.Conventions.Add(_ => new CitextOnlyInExtensionsSchemaConvention());

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        // citext sert aux emails et aux pseudos (comparaison insensible à la casse).
        modelBuilder.HasPostgresExtension(DbSchemas.Extensions, "citext");
        // Tables de l'outbox de Wolverine déclarées au modèle EF : la donnée et les messages à envoyer partent dans
        // la même transaction. Elles sont créées par Wolverine au démarrage, pas par les
        // migrations EF, qui les excluent (la migration MapWolverineEnvelopeStorage est vide exprès).
        modelBuilder.MapWolverineEnvelopeStorage(DbSchemas.Messaging);
        var assembly = typeof(InSecondsDbContext).Assembly;
        // Les modules dont d'autres référencent les entités par leur nom de type (clés étrangères vers Players, Catalogue et Social, que les autres modules ne
        // peuvent pas importer) d'abord : EF ne trouve une entité par son nom que si elle est déjà dans le modèle, sinon il en crée une autre à la place.
        // Players, puis Catalogue (qui référence Players pour les propositions des contributeurs), puis Social (que Playlists référence pour ses défis de groupe),
        // puis le reste.
        modelBuilder.ApplyConfigurationsFromAssembly(assembly, type => IsModule(type, "Players"));
        modelBuilder.ApplyConfigurationsFromAssembly(assembly, type => IsModule(type, "Catalogue"));
        modelBuilder.ApplyConfigurationsFromAssembly(assembly, type => IsModule(type, "Social"));
        modelBuilder.ApplyConfigurationsFromAssembly(assembly, type => !IsModule(type, "Players") && !IsModule(type, "Catalogue") && !IsModule(type, "Social"));
    }
}

/// <summary>
/// Npgsql déclare de lui-même l'extension de chaque type utilisé par une colonne (<c>citext</c>), hors
/// de tout schéma, en plus de celle déclarée dans <c>extensions</c> : un second <c>CREATE EXTENSION</c>,
/// sans effet mais trompeur. Ajoutée après les conventions d'Npgsql, celle-ci le retire.
/// </summary>
internal sealed class CitextOnlyInExtensionsSchemaConvention : IModelFinalizingConvention
{
    public void ProcessModelFinalizing(IConventionModelBuilder modelBuilder, IConventionContext<IConventionModelBuilder> context) =>
        modelBuilder.Metadata.RemoveAnnotation("Npgsql:PostgresExtension:citext");
}

/// <summary>Table <c>data_protection_keys</c>, sous la forme qu'attend <c>PersistKeysToDbContext</c>.</summary>
internal sealed class DataProtectionKeyConfiguration : IEntityTypeConfiguration<DataProtectionKey>
{
    public void Configure(EntityTypeBuilder<DataProtectionKey> builder) =>
        builder.ToTable("data_protection_keys", DbSchemas.Infra);
}
