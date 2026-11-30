namespace InSeconds.Api.Infrastructure.Seo;

/// <summary>Une page du front à lister dans <c>/sitemap.xml</c> : son chemin (<c>/history/daily/2026-10-21</c>) et sa date de modification, si elle en porte une.</summary>
public sealed record SitemapEntry(string Path, DateOnly? LastModified);

/// <summary>
/// Ce qu'un module ajoute au plan du site : les pages publiques qu'il possède et que les moteurs de recherche peuvent indexer (pour Daily,
/// les jours passés publiés). Chaque module qui en a l'ajoute au conteneur ; <c>/sitemap.xml</c> les liste après les pages fixes, dans
/// l'ordre d'enregistrement. L'endpoint ne connaît aucun module.
/// </summary>
public interface ISitemapContributor
{
    Task<IReadOnlyList<SitemapEntry>> GetEntriesAsync(CancellationToken ct);
}
