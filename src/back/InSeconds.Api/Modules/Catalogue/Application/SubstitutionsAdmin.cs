using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Deezer;
using Microsoft.AspNetCore.Mvc;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Catalogue.Application;

/// <summary>
/// Un remplacement actif d'extrait, tel que l'admin le lit : le titre d'origine (sans extrait chez Deezer), sa version jouable, le type et l'origine. Des identifiants et des
/// métadonnées Deezer seulement : jamais d'adresse d'extrait (elle se demande fraîche au clic, piège 14), jamais de pochette (piège 47), aucun joueur.
/// <paramref name="Kind"/> : <c>same_isrc</c> ou <c>close_version</c> ; <paramref name="Origin"/> : <c>deezer_playlist</c>, <c>spotify_playlist</c>, <c>hand_made</c> ou <c>catalogue</c>.
/// </summary>
public sealed record SubstitutionListItem(
    long Id, long OriginalDeezerTrackId, string OriginalArtist, string OriginalTitle, int? OriginalDurationSeconds,
    long ReplacementDeezerTrackId, string ReplacementArtist, string ReplacementTitle, int? ReplacementDurationSeconds,
    string Kind, string Origin, DateTimeOffset CreatedAt);

public static class SubstitutionNames
{
    public static string KindName(Contracts.SubstitutionKind kind) => kind == Contracts.SubstitutionKind.SameIsrc ? "same_isrc" : "close_version";

    public static string OriginName(SubstitutionOrigin origin) => origin switch
    {
        SubstitutionOrigin.DeezerPlaylist => "deezer_playlist",
        SubstitutionOrigin.SpotifyPlaylist => "spotify_playlist",
        SubstitutionOrigin.HandMade => "hand_made",
        _ => "catalogue",
    };
}

public static class ListSubstitutionsEndpoint
{
    /// <summary>Les remplacements les plus récents rendus au plus : la page les pagine côté navigateur, comme la liste des morceaux.</summary>
    public const int MaxRows = 1000;

    /// <summary>
    /// <c>GET /api/admin/catalogue/substitutions</c> : les remplacements actifs d'extraits, du plus récent au plus ancien (au plus <see cref="MaxRows"/>), en **lecture seule**. Ne dépend
    /// pas du réglage <c>Catalogue:Substitution:Enabled</c> : fermé, la liste reste lisible.
    /// </summary>
    [WolverineGet("/api/admin/catalogue/substitutions", OperationId = "listSubstitutions")]
    public static Task<IReadOnlyList<SubstitutionListItem>> Get(ICatalogueQueries queries, CancellationToken ct) => queries.ListSubstitutionsAsync(MaxRows, ct);
}

/// <summary>Ce que l'écoute d'un titre a trouvé : la réponse de Deezer pour son extrait.</summary>
public sealed record SubstitutionPreviewLookup(PreviewLookup Preview);

public static class GetSubstitutionPreviewEndpoint
{
    public static async Task<SubstitutionPreviewLookup> LoadAsync(long deezerTrackId, IPreviewProvider previews, CancellationToken ct) =>
        new(await previews.GetPreviewAsync(deezerTrackId, ct));

    public static ProblemDetails Validate(SubstitutionPreviewLookup lookup) => lookup.Preview switch
    {
        PreviewLookup.Unavailable => CatalogueProblems.DeezerUnavailable(),
        PreviewLookup.Missing => CatalogueProblems.CandidatePreviewMissing(),
        _ => WolverineContinue.NoProblems,
    };

    /// <summary>
    /// <c>GET /api/admin/catalogue/substitutions/previews/{deezerTrackId}</c> : une adresse d'extrait neuve pour écouter l'un des deux titres d'un remplacement (demandée à Deezer à chaque clic,
    /// elle expire, jamais gardée). 422 <c>catalogue.candidate_preview_missing</c> si Deezer n'a pas d'extrait, 503 <c>catalogue.deezer_unavailable</c> s'il ne répond pas (piège 16).
    /// </summary>
    [WolverineGet("/api/admin/catalogue/substitutions/previews/{deezerTrackId}", OperationId = "getSubstitutionPreview")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status503ServiceUnavailable)]
    public static CandidatePreview Get([NotBody] SubstitutionPreviewLookup lookup) => new(((PreviewLookup.Found)lookup.Preview).Url);
}
