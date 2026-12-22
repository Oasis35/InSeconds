namespace InSeconds.Api.Modules.Catalogue.Domain;

/// <summary>Ce que l'écran de revue affiche d'abord : les lignes à relire, relues, refusées ou choisies à la main.</summary>
public enum SubstitutionReviewView
{
    ToReview = 0,
    Reviewed = 1,
    Rejected = 2,
    Chosen = 3,
    All = 4,
}

public enum SubstitutionReviewSort
{
    /// <summary>Les versions proches d'abord, puis l'écart de durée décroissant : ce qui a le plus de chances d'être faux.</summary>
    Risk = 0,
    Recent = 1,
}

/// <param name="Kind">1 même ISRC, 2 version proche ; <c>null</c> : tous.</param>
/// <param name="MinGapSeconds">Écart de durée minimal entre l'original et le remplaçant ; <c>null</c> : aucun filtre.</param>
/// <param name="Origin">La liste d'où vient la demande (1 à 4) ; <c>null</c> : toutes.</param>
/// <param name="Text">Artiste, titre ou « Artiste Titre » de l'original ou du remplaçant (piège 28).</param>
/// <param name="SampleSize">Un échantillon à relire : les lignes à relire les plus risquées d'abord, complétées au hasard ; <c>null</c> : la liste paginée.</param>
/// <param name="OriginalIds">Se limiter aux remplacements de ces titres d'origine (ceux d'une playlist), compteurs compris ; <c>null</c> : tous.</param>
public sealed record SubstitutionReviewQuery(
    SubstitutionReviewView View, int? Kind, int? MinGapSeconds, int? Origin, string? Text, SubstitutionReviewSort Sort, int Page, int PageSize, int? SampleSize, IReadOnlyCollection<long>? OriginalIds = null);

/// <summary>Les effectifs de l'écran, indépendants des filtres : ce sont les compteurs-filtres.</summary>
public sealed record SubstitutionReviewCounts(int ToReview, int Reviewed, int Rejected, int Chosen, int CloseVersions);

public sealed record SubstitutionReviewPage(IReadOnlyList<DeezerSubstitution> Rows, int Total, SubstitutionReviewCounts Counts);

/// <summary>
/// La revue des remplacements par l'admin : lecture filtrée et décisions (« c'est bon », refuser, rétablir). Les écritures partent tout de suite (SQL direct, comme
/// <see cref="ISubstitutionStore"/>) et ne touchent jamais une ligne déjà décidée dans le même sens.
/// </summary>
public interface ISubstitutionReview
{
    Task<SubstitutionReviewPage> ListAsync(SubstitutionReviewQuery query, CancellationToken ct);

    Task<DeezerSubstitution?> FindAsync(long id, CancellationToken ct);

    /// <summary>« C'est bon » : la ligne active devient relue et verrouillée. Rend faux si la ligne n'est pas active.</summary>
    Task<bool> ConfirmAsync(long id, DateTimeOffset now, CancellationToken ct);

    /// <summary>Refuse la ligne active : l'original redevient muet, le couple n'est jamais reproposé. Rend faux si la ligne n'est pas active.</summary>
    Task<bool> RejectAsync(long id, DateTimeOffset now, CancellationToken ct);

    /// <summary>
    /// « Changer » : l'admin choisit lui-même le remplaçant. La ligne <paramref name="current"/> est refusée si elle est active, puis <paramref name="chosen"/> devient le remplacement actif de
    /// l'original, relu et verrouillé comme choisi à la main (un couple déjà connu, refusé compris, est rétabli plutôt que doublé). Le refus et la pose sont atomiques par la transaction de la
    /// route. Rend faux, sans rien changer, si la ligne active vient d'être décidée par un autre admin.
    /// </summary>
    Task<bool> ChooseAsync(DeezerSubstitution current, DeezerSubstitution chosen, DateTimeOffset now, CancellationToken ct);

    /// <summary>Rétablit un refus (la ligne redevient active, à relire), sauf si l'original a déjà un autre remplacement actif. Rend faux dans ce cas.</summary>
    Task<bool> RestoreAsync(long id, DateTimeOffset now, CancellationToken ct);
}
