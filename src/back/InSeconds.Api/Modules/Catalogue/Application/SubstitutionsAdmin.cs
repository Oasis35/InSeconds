using FluentValidation;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Catalogue.Domain;
using ITrackMetadataSource = InSeconds.Deezer.ITrackMetadataSource;
using TrackMetadataLookup = InSeconds.Deezer.TrackMetadataLookup;
using PlayableVersionFinder = InSeconds.Deezer.PlayableVersionFinder;
using Microsoft.AspNetCore.Mvc;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Catalogue.Application;

// La revue des remplacements d'extraits par l'admin (écran Contenu > Remplacements) : lire, relire (« c'est bon »), refuser, rétablir. Toute route /api/admin* reçoit la
// policy Admin d'office. Que des identifiants et des métadonnées : ni audio, ni pochette, ni adresse d'extrait (pièges 14 et 47), aucun joueur (piège 48). Une ligne relue
// ou choisie par l'admin n'est ni réécrite ni purgée par le moteur (piège 61).

/// <param name="Reasons">Pourquoi ce n'est pas un titre identique de même durée : <c>partial_artist</c>, <c>numbered_part</c>, <c>remaster</c>, <c>extra_precision</c>, <c>large_gap</c> ; vide pour un même ISRC identique. Relevées quand le moteur a trouvé le remplaçant ; recalculées des métadonnées gardées pour une ligne plus ancienne.</param>
/// <param name="FoundBy"><c>isrc</c>, <c>fields</c> (recherche par champs) ou <c>free_text</c> ; <c>null</c> pour une ligne d'avant ce relevé.</param>
/// <param name="DurationGapSeconds">L'écart de durée (positif : le remplaçant dure plus) ; <c>null</c> quand l'une des durées est inconnue.</param>
/// <param name="Kind"><c>same_isrc</c> ou <c>close_version</c>.</param>
/// <param name="Origin"><c>deezer</c>, <c>spotify</c>, <c>hand_made</c> ou <c>catalogue</c> : la liste d'où le titre muet a été lu.</param>
/// <param name="Status"><c>active</c> ou <c>rejected</c>.</param>
/// <param name="Decision"><c>unreviewed</c>, <c>confirmed</c> (relu, verrouillé) ou <c>chosen</c> (choisi à la main, verrouillé).</param>
public sealed record SubstitutionResponse(
    long Id, long OriginalDeezerTrackId, string OriginalArtist, string OriginalTitle, int? OriginalDurationSeconds,
    long ReplacementDeezerTrackId, string ReplacementArtist, string ReplacementTitle, int? ReplacementDurationSeconds,
    string? Isrc, string Kind, string Origin, string Status, string Decision, string? FoundBy, int? DurationGapSeconds, IReadOnlyList<string> Reasons,
    DateTimeOffset CreatedAt, DateTimeOffset? DecidedAt, DateTimeOffset? RejectedAt, IReadOnlyList<SubstitutionPlaylistResponse> Playlists);

/// <summary>Une playlist qui utilise ce titre, et l'identifiant qui mène à sa fiche dans l'admin.</summary>
public sealed record SubstitutionPlaylistResponse(int Id, string Title);

/// <summary>La playlist à laquelle la liste est limitée : son nom et sa taille annoncée (<c>null</c> si inconnue).</summary>
public sealed record SubstitutionPlaylistFilterResponse(int Id, string Title, int? Announced);

/// <param name="Total">Les lignes qui passent les filtres (toutes pages) ; la taille de l'échantillon pour un échantillon.</param>
/// <param name="Playlist">Avec <c>playlist</c> : la playlist demandée ; les compteurs ne parlent alors que de ses titres. <c>null</c> sinon.</param>
public sealed record SubstitutionsResponse(
    IReadOnlyList<SubstitutionResponse> Items, int Total, int ToReview, int Reviewed, int Rejected, int Chosen, int CloseVersions, SubstitutionPlaylistFilterResponse? Playlist = null);

internal static class SubstitutionMapping
{
    public static SubstitutionResponse ToResponse(DeezerSubstitution s, IReadOnlyList<SubstitutionPlaylist>? playlists = null) => new(
        s.Id, s.OriginalDeezerTrackId, s.OriginalArtist, s.OriginalTitle, s.OriginalDurationSeconds,
        s.ReplacementDeezerTrackId, s.ReplacementArtist, s.ReplacementTitle, s.ReplacementDurationSeconds,
        s.Isrc, s.Kind == SubstitutionKind.SameIsrc ? "same_isrc" : "close_version",
        s.Origin switch { SubstitutionOrigin.DeezerPlaylist => "deezer", SubstitutionOrigin.SpotifyPlaylist => "spotify", SubstitutionOrigin.AppleMusicPlaylist => "apple_music", SubstitutionOrigin.HandMade => "hand_made", _ => "catalogue" },
        s.Status == SubstitutionStatus.Active ? "active" : "rejected",
        s.Decision switch { SubstitutionDecision.Confirmed => "confirmed", SubstitutionDecision.Chosen => "chosen", _ => "unreviewed" },
        s.FoundBy switch { 1 => "isrc", 2 => "fields", 3 => "free_text", _ => null },
        s.OriginalDurationSeconds is { } o && s.ReplacementDurationSeconds is { } r ? r - o : null,
        // Relevées quand le moteur a trouvé ; une ligne d'avant ce relevé les recalcule des métadonnées gardées.
        s.MatchReasons is not null
            ? [.. s.MatchReasons.Split(',', StringSplitOptions.RemoveEmptyEntries)]
            : s.Kind == SubstitutionKind.SameIsrc && s.OriginalDurationSeconds == s.ReplacementDurationSeconds
            ? []
            : PlayableVersionFinder.Reasons(s.OriginalArtist, s.OriginalTitle, s.OriginalDurationSeconds, s.ReplacementArtist, s.ReplacementTitle, s.ReplacementDurationSeconds),
        s.CreatedAt, s.DecidedAt, s.RejectedAt, [.. (playlists ?? []).Select(p => new SubstitutionPlaylistResponse(p.Id, p.Title))]);
}

/// <param name="Scope">La playlist demandée et ses titres d'origine ; <c>null</c> sans <c>playlist</c>, ou si aucun mode ne la connaît.</param>
public sealed record SubstitutionsListLoaded(bool PlaylistRequested, SubstitutionPlaylistScope? Scope);

public static class ListSubstitutionsEndpoint
{
    public const int MaxPageSize = 100;
    public const int MaxPage = 100_000;
    public const int MaxTextLength = 100;
    public const int MaxSample = 100;

    /// <summary>La playlist demandée, lue chez les modes qui gardent des playlists (Catalogue n'en connaît aucun) : le premier qui la connaît répond.</summary>
    public static async Task<SubstitutionsListLoaded> LoadAsync([FromQuery] int? playlist, SubstitutionPlaylistLinks links, CancellationToken ct) =>
        playlist is { } id ? new SubstitutionsListLoaded(true, await links.ScopeOfAsync(id, ct)) : new SubstitutionsListLoaded(false, null);

    public static ProblemDetails Validate(SubstitutionsListLoaded loaded) =>
        loaded is { PlaylistRequested: true, Scope: null } ? CatalogueProblems.SubstitutionPlaylistNotFound() : WolverineContinue.NoProblems;

    /// <summary>
    /// <c>GET /api/admin/catalogue/substitutions</c> : les remplacements, du plus risqué au moins risqué par défaut. <c>view</c> : <c>toReview</c> (défaut), <c>reviewed</c>,
    /// <c>rejected</c>, <c>chosen</c>, <c>all</c> ; <c>kind</c> (1 ou 2), <c>minGap</c> (secondes), <c>origin</c> (1 à 4), <c>text</c> (artiste, titre ou « Artiste Titre »), <c>sort</c> : <c>risk</c>
    /// (défaut) ou <c>recent</c>, <c>page</c> (à partir de 1) et <c>pageSize</c> (au plus 100, 30 par défaut). <c>sample</c> (1 à 100) rend à la place un échantillon à relire :
    /// d'abord les plus risqués (versions proches, écart de plus de 10 s), complétés au hasard. Les compteurs ne dépendent d'aucun filtre, sauf <c>playlist</c> (l'identifiant d'une playlist
    /// de l'écran Playlists) : la liste, l'échantillon et les compteurs se limitent alors aux titres d'origine de cette playlist (muets de son pool, de sa liste en cache, remplacés dans son
    /// dernier défi), et la réponse porte la playlist ; 404 <c>catalogue.substitution_playlist_not_found</c> si aucun mode ne la connaît. Chaque ligne dit dans quelles playlists son titre est utilisé.
    /// </summary>
    [WolverineGet("/api/admin/catalogue/substitutions", OperationId = "listSubstitutions")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public static async Task<SubstitutionsResponse> Get(
        [NotBody] SubstitutionsListLoaded loaded, ISubstitutionReview review, SubstitutionPlaylistLinks links, [FromQuery] string? view, [FromQuery] int? kind, [FromQuery] int? minGap,
        [FromQuery] int? origin, [FromQuery] string? text, [FromQuery] string? sort, [FromQuery] int? page, [FromQuery] int? pageSize, [FromQuery] int? sample, CancellationToken ct)
    {
        var query = new SubstitutionReviewQuery(
            view switch { "reviewed" => SubstitutionReviewView.Reviewed, "rejected" => SubstitutionReviewView.Rejected, "chosen" => SubstitutionReviewView.Chosen, "all" => SubstitutionReviewView.All, _ => SubstitutionReviewView.ToReview },
            kind is 1 or 2 ? kind : null, minGap is > 0 ? minGap : null, origin is >= 1 and <= 4 ? origin : null, text is { Length: > MaxTextLength } ? text[..MaxTextLength] : text,
            sort == "recent" ? SubstitutionReviewSort.Recent : SubstitutionReviewSort.Risk,
            Math.Clamp(page ?? 1, 1, MaxPage), Math.Clamp(pageSize ?? 30, 1, MaxPageSize), sample is >= 1 ? Math.Min(sample.Value, MaxSample) : null, loaded.Scope?.Originals);
        var result = await review.ListAsync(query, ct);
        var c = result.Counts;
        var originals = result.Rows.Select(r => r.OriginalDeezerTrackId).Distinct().ToList();
        var used = await links.UsedByAsync(originals, ct);
        return new SubstitutionsResponse(
            [.. result.Rows.Select(r => SubstitutionMapping.ToResponse(r, used.GetValueOrDefault(r.OriginalDeezerTrackId)))], result.Total, c.ToReview, c.Reviewed, c.Rejected, c.Chosen, c.CloseVersions,
            loaded.Scope is { } scope ? new SubstitutionPlaylistFilterResponse(scope.Playlist.Id, scope.Playlist.Title, scope.Announced) : null);
    }
}

/// <summary>La ligne à décider, ou <c>null</c> si elle n'existe pas.</summary>
public sealed record SubstitutionDecisionLoaded(DeezerSubstitution? Row);

public static class ConfirmSubstitutionEndpoint
{
    public static async Task<SubstitutionDecisionLoaded> LoadAsync(long id, ISubstitutionReview review, CancellationToken ct) => new(await review.FindAsync(id, ct));

    public static ProblemDetails Validate(SubstitutionDecisionLoaded loaded) => loaded.Row switch
    {
        null => CatalogueProblems.SubstitutionNotFound(),
        { Status: SubstitutionStatus.Rejected } => CatalogueProblems.SubstitutionNotActive(),
        _ => WolverineContinue.NoProblems,
    };

    /// <summary>
    /// <c>PUT /api/admin/catalogue/substitutions/{id}/confirm</c> : « c'est bon », 204. La ligne est relue et verrouillée : le moteur ne la réécrit plus et la purge des dormants
    /// l'épargne (piège 61). Idempotent. 404 si elle n'existe pas, 409 <c>catalogue.substitution_not_active</c> si elle est refusée.
    /// </summary>
    [WolverinePut("/api/admin/catalogue/substitutions/{id}/confirm", OperationId = "confirmSubstitution")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [EmptyResponse]
    public static Task Put([NotBody] SubstitutionDecisionLoaded loaded, ISubstitutionReview review, TimeProvider time, CancellationToken ct) =>
        review.ConfirmAsync(loaded.Row!.Id, time.GetUtcNow(), ct);
}

public static class RejectSubstitutionEndpoint
{
    public static async Task<SubstitutionDecisionLoaded> LoadAsync(long id, ISubstitutionReview review, CancellationToken ct) => new(await review.FindAsync(id, ct));

    public static ProblemDetails Validate(SubstitutionDecisionLoaded loaded) => loaded.Row switch
    {
        null => CatalogueProblems.SubstitutionNotFound(),
        { Status: SubstitutionStatus.Rejected } => CatalogueProblems.SubstitutionNotActive(),
        _ => WolverineContinue.NoProblems,
    };

    /// <summary>
    /// <c>PUT /api/admin/catalogue/substitutions/{id}/reject</c> : refuse le remplacement, 204. Le titre d'origine redevient muet au prochain tirage ; le couple reste gardé,
    /// refusé, et le moteur ne cherche plus de remplaçant à cet original (un refus n'est jamais contourné). 404 si la ligne n'existe pas, 409 <c>catalogue.substitution_not_active</c>
    /// si elle est déjà refusée.
    /// </summary>
    [WolverinePut("/api/admin/catalogue/substitutions/{id}/reject", OperationId = "rejectSubstitution")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [EmptyResponse]
    public static Task Put([NotBody] SubstitutionDecisionLoaded loaded, ISubstitutionReview review, TimeProvider time, CancellationToken ct) =>
        review.RejectAsync(loaded.Row!.Id, time.GetUtcNow(), ct);
}

/// <summary>Un refus à rétablir : la ligne, et si l'original a déjà un autre remplacement actif.</summary>
public sealed record SubstitutionRestoreLoaded(DeezerSubstitution? Row, bool OriginalTaken);

public static class RestoreSubstitutionEndpoint
{
    public static async Task<SubstitutionRestoreLoaded> LoadAsync(long id, ISubstitutionReview review, ISubstitutionStore store, CancellationToken ct)
    {
        var row = await review.FindAsync(id, ct);
        var taken = row is { Status: SubstitutionStatus.Rejected } && (await store.FindActiveAsync([row.OriginalDeezerTrackId], ct)).Count > 0;
        return new SubstitutionRestoreLoaded(row, taken);
    }

    public static ProblemDetails Validate(SubstitutionRestoreLoaded loaded) => loaded switch
    {
        { Row: null } => CatalogueProblems.SubstitutionNotFound(),
        { Row.Status: SubstitutionStatus.Active } => WolverineContinue.NoProblems,
        { OriginalTaken: true } => CatalogueProblems.SubstitutionOriginalTaken(),
        _ => WolverineContinue.NoProblems,
    };

    /// <summary>
    /// <c>PUT /api/admin/catalogue/substitutions/{id}/restore</c> : rétablit un refus, 204 : la ligne redevient active, à relire. Idempotent sur une ligne déjà active. 404 si elle
    /// n'existe pas, 409 <c>catalogue.substitution_original_taken</c> si le titre a déjà un autre remplacement actif.
    /// </summary>
    [WolverinePut("/api/admin/catalogue/substitutions/{id}/restore", OperationId = "restoreSubstitution")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [EmptyResponse]
    public static async Task Put([NotBody] SubstitutionRestoreLoaded loaded, ISubstitutionReview review, TimeProvider time, CancellationToken ct)
    {
        if (loaded.Row!.Status == SubstitutionStatus.Rejected)
            await review.RestoreAsync(loaded.Row.Id, time.GetUtcNow(), ct);
    }
}

/// <summary>Le remplaçant que l'admin a choisi : son identifiant Deezer (un résultat de la recherche, avec un extrait).</summary>
public sealed record ReplaceSubstitution(long DeezerTrackId);

public sealed class ReplaceSubstitutionValidator : AbstractValidator<ReplaceSubstitution>
{
    public ReplaceSubstitutionValidator() => RuleFor(x => x.DeezerTrackId).GreaterThan(0);
}

/// <summary>La ligne à changer, si l'original a déjà un autre remplacement actif (un refus qu'on voudrait remplacer sous un autre), et ce que Deezer dit du remplaçant choisi.</summary>
public sealed record SubstitutionReplaceLoaded(DeezerSubstitution? Row, bool OriginalTaken, TrackMetadataLookup? Lookup);

public static class ReplaceSubstitutionEndpoint
{
    public static async Task<SubstitutionReplaceLoaded> LoadAsync(
        long id, ReplaceSubstitution request, ISubstitutionReview review, ISubstitutionStore store, ITrackMetadataSource deezer, CancellationToken ct)
    {
        var row = await review.FindAsync(id, ct);
        if (row is null)
            return new SubstitutionReplaceLoaded(null, false, null);

        var taken = row.Status == SubstitutionStatus.Rejected && (await store.FindActiveAsync([row.OriginalDeezerTrackId], ct)).Count > 0;
        if (taken)
            return new SubstitutionReplaceLoaded(row, true, null);

        // Le titre muet lui-même n'est jamais son propre remplaçant : on n'appelle pas Deezer pour le savoir.
        if (request.DeezerTrackId == row.OriginalDeezerTrackId)
            return new SubstitutionReplaceLoaded(row, false, new TrackMetadataLookup.NotFound());

        return new SubstitutionReplaceLoaded(row, false, await deezer.GetTrackAsync(request.DeezerTrackId, ct));
    }

    public static ProblemDetails Validate(SubstitutionReplaceLoaded loaded) => loaded switch
    {
        { Row: null } => CatalogueProblems.SubstitutionNotFound(),
        { OriginalTaken: true } => CatalogueProblems.SubstitutionOriginalTaken(),
        { Lookup: TrackMetadataLookup.Unavailable } => CatalogueProblems.DeezerUnavailable(),
        { Lookup: TrackMetadataLookup.Found { Track.PreviewUrl: { Length: > 0 } } } => WolverineContinue.NoProblems,
        _ => CatalogueProblems.SubstitutionReplacementUnplayable(),
    };

    /// <summary>
    /// <c>PUT /api/admin/catalogue/substitutions/{id}/replace</c> : « Changer », l'admin choisit lui-même le remplaçant (un résultat de la recherche Deezer qui a un extrait), 204.
    /// L'ancienne ligne est refusée, la nouvelle devient le remplacement actif de l'original, relue et verrouillée (choisie à la main, piège 61) ; un refus se change aussi. 404 si la
    /// ligne n'existe pas, 409 <c>catalogue.substitution_original_taken</c> si l'original a déjà un autre remplacement actif (cas d'un refus), 422
    /// <c>catalogue.substitution_replacement_unplayable</c> si Deezer n'a pas d'extrait pour ce titre, 503 si Deezer ne répond pas.
    /// </summary>
    [WolverinePut("/api/admin/catalogue/substitutions/{id}/replace", OperationId = "replaceSubstitution")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status503ServiceUnavailable)]
    [EmptyResponse]
    public static Task Put(ReplaceSubstitution request, [NotBody] SubstitutionReplaceLoaded loaded, ISubstitutionReview review, TimeProvider time, CancellationToken ct)
    {
        var row = loaded.Row!;
        var found = ((TrackMetadataLookup.Found)loaded.Lookup!).Track;
        var sameRecording = row.Isrc is not null && string.Equals(row.Isrc, found.Isrc, StringComparison.OrdinalIgnoreCase);
        var reasons = PlayableVersionFinder.Reasons(row.OriginalArtist, row.OriginalTitle, row.OriginalDurationSeconds, found.Artist, found.Title, found.DurationSeconds);
        var chosen = DeezerSubstitution.Create(
            row.OriginalDeezerTrackId, row.OriginalArtist, row.OriginalTitle, row.OriginalDurationSeconds,
            found.DeezerTrackId, found.Artist, found.Title, found.AlbumId, found.DurationSeconds,
            sameRecording ? found.Isrc : null, sameRecording ? Contracts.SubstitutionKind.SameIsrc : Contracts.SubstitutionKind.CloseVersion, row.Origin, time.GetUtcNow(),
            matchReasons: string.Join(',', reasons));
        return review.ChooseAsync(row, chosen, time.GetUtcNow(), ct);
    }
}
