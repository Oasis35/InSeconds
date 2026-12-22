using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Playlists.Domain;
using Microsoft.AspNetCore.Mvc;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Playlists.Application;

// L'écran Playlists de l'admin (Contenu) : les playlists déposées par les joueurs, en lecture seule. Toute route /api/admin* reçoit la policy Admin automatiquement.
// L'admin voit le pseudo du déposant, le titre de la playlist, ses compteurs et l'état de ses morceaux ; jamais le code du lien (un secret qui donne le jeu),
// ni une pochette, ni un audio, ni une adresse d'extrait (pièges 14 et 47). Rien n'est écrit, rien n'est journalisé de ce qu'il lit.

/// <param name="Id">L'identifiant dans l'écran : celui du défi le plus récent de la playlist (n'importe quel défi de la playlist mène à sa fiche).</param>
/// <param name="CreatorPseudo">Le pseudo du déposant (toujours un compte) ; vide s'il est introuvable.</param>
/// <param name="LastActivityAt">La dernière partie, sinon la création du dernier défi : l'ordre de la liste.</param>
/// <param name="Challenges">Combien de défis (tirages) la playlist a eus.</param>
/// <param name="Announced">La taille annoncée par le service d'origine (ou du pool, pour une playlist faite à la main) ; <c>null</c> si inconnue.</param>
/// <param name="Playable">Les morceaux jouables ; <c>null</c> si jamais comptés.</param>
/// <param name="Silent">Les morceaux muets **sans solution** (ceux qui ont une version jouable de remplacement n'en font plus partie) ; <c>null</c> si jamais comptés.</param>
/// <param name="Replaced">Les morceaux du défi le plus récent qui sont la version jouable d'un titre muet.</param>
/// <param name="SentSilent">Les morceaux du défi le plus récent que Deezer a dits sans extrait (l'alerte que voit le créateur).</param>
/// <param name="CheckedAt">La dernière vérification : celle de la source (Deezer, Spotify) ou, pour une playlist faite à la main, celle des extraits de son pool ; <c>null</c> si jamais faite.</param>
/// <param name="NextCheckAt">La prochaine vérification prévue de la source ; <c>null</c> pour une playlist faite à la main.</param>
/// <param name="Gone">Le service d'origine ne trouve plus la playlist.</param>
/// <param name="Stale">La dernière vérification de la source date de plus de 24 h : rien ne la relit hors des visites de son créateur, ce n'est donc qu'une information.</param>
/// <param name="Problem">Au moins un muet sans solution, ou une playlist disparue.</param>
public sealed record AdminPlaylistResponse(
    int Id, string Title, string Kind, string? CreatorPseudo, DateTimeOffset CreatedAt, DateTimeOffset? LastPlayedAt, DateTimeOffset LastActivityAt, int Challenges, int Sessions, int Finished, int Abandoned,
    int? Announced, int? Playable, int? Silent, int Replaced, int SentSilent, DateTimeOffset? CheckedAt, DateTimeOffset? NextCheckAt, bool Gone, bool Stale, bool Problem);

public sealed record AdminPlaylistsResponse(IReadOnlyList<AdminPlaylistResponse> Playlists);

/// <param name="State"><c>playable</c>, <c>silent</c> (Deezer l'a dit sans extrait) ou <c>replaced</c> (la version jouable d'un titre muet).</param>
/// <param name="Substitution"><c>same_isrc</c> ou <c>close_version</c> pour un titre remplacé, sinon <c>null</c>.</param>
public sealed record AdminChallengeTrackResponse(int Position, string Artist, string Title, string State, string? Substitution, DateTimeOffset? SilentNotedAt);

/// <param name="State"><c>unknown</c>, <c>playable</c>, <c>silent</c> (muet sans solution) ou <c>replaced</c> (muet qui a une version jouable).</param>
/// <param name="ReplacementArtist">Avec <c>replaced</c> : l'artiste et le titre de la version jouable, et son type (<c>same_isrc</c> ou <c>close_version</c>).</param>
public sealed record AdminPoolTrackResponse(
    string Artist, string Title, string State, DateTimeOffset AddedAt, DateTimeOffset? CheckedAt, string? ReplacementArtist, string? ReplacementTitle, string? ReplacementKind);

public sealed record AdminPlaylistDetailResponse(AdminPlaylistResponse Playlist, IReadOnlyList<AdminChallengeTrackResponse> Tracks, IReadOnlyList<AdminPoolTrackResponse> Pool);

public sealed record AdminPlaylistsLoaded(
    IReadOnlyList<AdminPlaylistRow> Rows, IReadOnlyDictionary<long, PlaylistSourceInfo> Infos, IReadOnlyDictionary<(Guid CreatorId, long PlaylistId), AdminPoolSnapshot> Pools,
    IReadOnlyDictionary<long, SubstitutionInfo> Applied);

internal static class AdminPlaylistsSteps
{
    /// <summary>La limite de lignes de la liste : le filtre texte et le regroupement par déposant sont faits par l'écran.</summary>
    public const int MaxRows = 1000;

    public static async Task<AdminPlaylistsLoaded> LoadAsync(
        IReadOnlyList<AdminPlaylistRow> rows, IReadOnlyDictionary<(Guid CreatorId, long PlaylistId), AdminPoolSnapshot> pools, IPlaylistSourceStore sources, ITrackSubstitutions substitutions,
        CancellationToken ct)
    {
        var infos = await sources.FindAsync([.. rows.Where(r => r.Kind is "deezer" or "spotify").Select(r => r.PlaylistId).Distinct()], ct);
        // Les muets d'un pool qui ont une version jouable n'en sont plus : la même lecture de la table que « Tes playlists », mais **sans rien écrire** (PeekAsync : pas de date de lecture touchée).
        var applied = await substitutions.PeekAsync([.. pools.Values.SelectMany(p => p.Members.Silent).Distinct()], ct);
        return new AdminPlaylistsLoaded(rows, infos, pools, applied);
    }

    public static AdminPlaylistResponse ToResponse(AdminPlaylistRow row, AdminPlaylistsLoaded loaded, IReadOnlyDictionary<Guid, string> pseudos, DateTimeOffset now)
    {
        var info = row.Kind is "deezer" or "spotify" ? loaded.Infos.GetValueOrDefault(row.PlaylistId) : null;
        loaded.Pools.TryGetValue((row.CreatorId, row.PlaylistId), out var snapshot);
        PoolCounts? pooled = null;
        if (snapshot is not null && row.Kind is "hand" or "spotify")
            pooled = PoolSubstitutions.AdjustOne(new PoolCounts(snapshot.Members.Drawable.Count, snapshot.Members.Silent.Count), snapshot.Members, loaded.Applied);
        var (announced, playable, silent) = PlaylistCounts.Resolve(row.Kind, info, pooled);

        var checkedAt = info?.CheckedAt ?? snapshot?.LastCheckedAt;
        var gone = info?.Gone ?? false;
        return new AdminPlaylistResponse(
            row.ChallengeId, row.Title, row.Kind, pseudos.GetValueOrDefault(row.CreatorId), row.CreatedAt, row.LastPlayedAt, row.LastActivityAt, row.Challenges, row.Sessions, row.Finished, row.Abandoned,
            announced, playable, silent, row.Replaced, row.SentSilent, checkedAt, info?.NextCheckAt, gone, PlaylistHealth.IsStale(info, now), PlaylistHealth.IsProblem(gone, silent));
    }
}

public static class ListAdminPlaylistsEndpoint
{
    public static async Task<AdminPlaylistsLoaded> LoadAsync(
        IPlaylistAdminQueries queries, IPlaylistSourceStore sources, ITrackSubstitutions substitutions, CancellationToken ct) =>
        await AdminPlaylistsSteps.LoadAsync(await queries.ListAsync(AdminPlaylistsSteps.MaxRows, ct), await queries.ListPoolsAsync(ct), sources, substitutions, ct);

    /// <summary>
    /// <c>GET /api/admin/playlists</c> : les playlists déposées par les joueurs (une ligne par créateur et playlist, la plus récemment active d'abord, mille au plus),
    /// avec le pseudo du déposant, les compteurs (les mêmes que « Tes playlists ») et les dates de vérification. Le filtre texte, « Par déposant » et le tri sont faits par l'écran.
    /// </summary>
    [WolverineGet("/api/admin/playlists", OperationId = "listAdminPlaylists")]
    public static async Task<AdminPlaylistsResponse> Get([NotBody] AdminPlaylistsLoaded loaded, IPlayerDirectory players, TimeProvider time, CancellationToken ct)
    {
        var pseudos = await players.GetPseudosAsync([.. loaded.Rows.Select(r => r.CreatorId).Distinct()], ct);
        var now = time.GetUtcNow();
        return new AdminPlaylistsResponse([.. loaded.Rows.Select(r => AdminPlaylistsSteps.ToResponse(r, loaded, pseudos, now))]);
    }
}

public static class GetAdminPlaylistEndpoint
{
    public sealed record Loaded(AdminPlaylistDetail? Detail, AdminPlaylistsLoaded? Context);

    public static async Task<Loaded> LoadAsync(int id, IPlaylistAdminQueries queries, IPlaylistSourceStore sources, ITrackSubstitutions substitutions, CancellationToken ct)
    {
        var detail = await queries.FindAsync(id, ct);
        if (detail is null)
            return new Loaded(null, null);
        // Le pool de ce créateur sur cette playlist, lu avec la fiche : rien d'un autre créateur n'est chargé.
        var pool = new Dictionary<(Guid, long), AdminPoolSnapshot>
        {
            [(detail.Row.CreatorId, detail.Row.PlaylistId)] = new(
                new PoolMembers(
                    [.. detail.Pool.Where(p => p.State != PreviewState.Silent).Select(p => p.DeezerTrackId)], [.. detail.Pool.Where(p => p.State == PreviewState.Silent).Select(p => p.DeezerTrackId)]),
                detail.Pool.Max(p => p.CheckedAt)),
        };
        var context = await AdminPlaylistsSteps.LoadAsync([detail.Row], detail.Pool.Count == 0 ? new Dictionary<(Guid CreatorId, long PlaylistId), AdminPoolSnapshot>() : pool, sources, substitutions, ct);
        return new Loaded(detail, context);
    }

    public static ProblemDetails Validate(Loaded loaded) => loaded.Detail is null ? PlaylistsProblems.ChallengeNotFound() : WolverineContinue.NoProblems;

    /// <summary>
    /// <c>GET /api/admin/playlists/{id}</c> : la fiche d'une playlist : ses compteurs, les morceaux de son défi le plus récent avec leur état (jouable, muet, remplacé) et son
    /// pool (playlist faite à la main, ou morceaux retrouvés d'une playlist Spotify) avec la version jouable de chaque muet qui en a une. 404 <c>playlists.challenge_not_found</c>.
    /// </summary>
    [WolverineGet("/api/admin/playlists/{id}", OperationId = "getAdminPlaylist")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public static async Task<AdminPlaylistDetailResponse> Get([NotBody] Loaded loaded, IPlayerDirectory players, TimeProvider time, CancellationToken ct)
    {
        var detail = loaded.Detail!;
        var pseudos = await players.GetPseudosAsync([detail.Row.CreatorId], ct);
        var summary = AdminPlaylistsSteps.ToResponse(detail.Row, loaded.Context!, pseudos, time.GetUtcNow());
        var applied = loaded.Context!.Applied;

        var tracks = detail.Tracks.Select(t => new AdminChallengeTrackResponse(
            t.Position, t.Artist, t.Title, t.Substitution is not null ? "replaced" : t.SilentNotedAt is not null ? "silent" : "playable", KindName(t.Substitution), t.SilentNotedAt)).ToList();
        var pool = detail.Pool.Select(p =>
        {
            var replacement = p.State == PreviewState.Silent ? applied.GetValueOrDefault(p.DeezerTrackId) : null;
            var state = replacement is not null ? "replaced" : p.State switch { PreviewState.Playable => "playable", PreviewState.Silent => "silent", _ => "unknown" };
            return new AdminPoolTrackResponse(p.Artist, p.Title, state, p.AddedAt, p.CheckedAt, replacement?.ReplacementArtist, replacement?.ReplacementTitle, KindName(replacement?.Kind));
        }).ToList();
        return new AdminPlaylistDetailResponse(summary, tracks, pool);
    }

    private static string? KindName(SubstitutionKind? kind) => kind switch { SubstitutionKind.SameIsrc => "same_isrc", SubstitutionKind.CloseVersion => "close_version", _ => null };
}
