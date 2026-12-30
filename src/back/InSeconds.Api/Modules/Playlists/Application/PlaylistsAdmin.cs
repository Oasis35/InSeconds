using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Playlists.Domain;
using Microsoft.AspNetCore.Mvc;
using Wolverine;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Playlists.Application;

// L'écran Playlists de l'admin (Jeux) : les playlists déposées par les joueurs, en lecture seule. Toute route /api/admin* reçoit la policy Admin automatiquement.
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
/// <param name="Searching">Une version jouable de ses muets est en train d'être cherchée en arrière-plan : <paramref name="Silent"/> va encore baisser.</param>
/// <param name="Problem">Au moins un muet sans solution une fois la recherche finie, ou une playlist disparue.</param>
/// <param name="TitleMasked">L'admin a masqué le titre et l'image aux joueurs ; <paramref name="Title"/> reste le vrai titre.</param>
/// <param name="ShownTitle">Le titre que lisent les joueurs : le vrai, ou le titre générique s'il est masqué.</param>
public sealed record AdminPlaylistResponse(
    int Id, string Title, string Kind, string? CreatorPseudo, DateTimeOffset CreatedAt, DateTimeOffset? LastPlayedAt, DateTimeOffset LastActivityAt, int Challenges, int Sessions, int Finished, int Abandoned,
    int? Announced, int? Playable, int? Silent, int Replaced, int SentSilent, DateTimeOffset? CheckedAt, DateTimeOffset? NextCheckAt, bool Gone, bool Stale, bool Searching, bool Problem,
    bool TitleMasked, string ShownTitle);

public sealed record AdminPlaylistsResponse(IReadOnlyList<AdminPlaylistResponse> Playlists);

/// <param name="State"><c>playable</c>, <c>silent</c> (Deezer l'a dit sans extrait) ou <c>replaced</c> (la version jouable d'un titre muet).</param>
/// <param name="Substitution"><c>same_isrc</c> ou <c>close_version</c> pour un titre remplacé, sinon <c>null</c>.</param>
public sealed record AdminChallengeTrackResponse(int Position, string Artist, string Title, string State, string? Substitution, DateTimeOffset? SilentNotedAt);

/// <param name="State"><c>unknown</c>, <c>playable</c>, <c>silent</c> (muet sans solution) ou <c>replaced</c> (muet qui a une version jouable).</param>
/// <param name="ReplacementArtist">Avec <c>replaced</c> : l'artiste et le titre de la version jouable, et son type (<c>same_isrc</c> ou <c>close_version</c>).</param>
public sealed record AdminPoolTrackResponse(
    string Artist, string Title, string State, DateTimeOffset AddedAt, DateTimeOffset? CheckedAt, string? ReplacementArtist, string? ReplacementTitle, string? ReplacementKind);

/// <summary>Un morceau muet sans solution : annoncé sans extrait par Deezer et sans version jouable, ou perdu à la conversion d'une playlist Spotify et pas retrouvé à la main.</summary>
/// <param name="Reason"><c>not_found</c> (rien chez Deezer), <c>refused</c> (des versions refusées) ou <c>null</c> (pas cherché depuis 24 h). Un morceau perdu à la conversion Spotify, sans identifiant Deezer, est <c>not_found</c>.</param>
public sealed record AdminSilentTrackResponse(string Artist, string Title, string? Reason);

/// <param name="Silent">Tous les morceaux muets sans solution de la playlist (pas seulement ceux du dernier tirage) : chez Deezer, ceux que la liste en cache donne sans extrait ; chez Spotify, les morceaux perdus pas encore retrouvés à la main puis les muets du pool ; à la main, les muets du pool. <c>null</c> quand la liste d'une playlist Deezer ou Spotify n'est pas en cache (la fiche ne la demande jamais au service : « Actualiser » la relit).</param>
/// <param name="OriginUrl">Le lien public de la playlist d'origine (Deezer ou Spotify) ; <c>null</c> pour une playlist faite à la main, qui n'existe que chez nous.</param>
/// <param name="Search">Où en est la recherche des versions jouables de ses muets ; <c>null</c> sans muet, pour une playlist Spotify, ou quand la liste d'une playlist Deezer n'est pas en cache.</param>
/// <param name="Composition">Ce qui explique les compteurs : remplacés de toute la playlist, doublons, titres que Deezer ne donne pas ; <c>null</c> quand la liste n'est pas en cache.</param>
public sealed record AdminPlaylistDetailResponse(
    AdminPlaylistResponse Playlist, IReadOnlyList<AdminChallengeTrackResponse> Tracks, IReadOnlyList<AdminPoolTrackResponse> Pool, IReadOnlyList<AdminSilentTrackResponse>? Silent,
    string? OriginUrl, AdminSilentSearchResponse? Search, PlaylistComposition? Composition);

/// <param name="Replaced">Les muets qui ont une version jouable.</param>
/// <param name="WithoutVersion">Les muets sans solution (cherchés sans succès, ou refusés).</param>
/// <param name="Left">Les muets encore à chercher.</param>
/// <param name="State"><c>running</c>, <c>done</c>, <c>unavailable</c> (Deezer n'a pas répondu, la recherche s'est arrêtée), <c>stalled</c> (la file n'avance plus) ou <c>idle</c> (rien en cours, « Actualiser » la lance).</param>
/// <param name="Since">En cours : son début ; arrêtée : son arrêt ; finie : le dernier titre traité ; <c>null</c> si inconnu.</param>
public sealed record AdminSilentSearchResponse(int Replaced, int WithoutVersion, int Left, string State, DateTimeOffset? Since);

public sealed record AdminPlaylistsLoaded(
    IReadOnlyList<AdminPlaylistRow> Rows, IReadOnlyDictionary<long, PlaylistSourceInfo> Infos, IReadOnlyDictionary<(Guid CreatorId, long PlaylistId), AdminPoolSnapshot> Pools,
    IReadOnlyDictionary<long, SubstitutionInfo> Applied, SubstitutionsInProgress InProgress, IReadOnlySet<long> MaskedTitles);

/// <summary>La recherche des versions jouables d'une playlist, vue de l'admin (lecture seule : rien n'est demandé à Deezer).</summary>
internal static class AdminSilentSearch
{
    /// <summary>
    /// Les muets d'une playlist Deezer sont ceux de sa liste en cache, ceux d'une playlist faite à la main sont ceux de son pool. <c>null</c> : aucun muet, liste inconnue, ou playlist
    /// Spotify (ses muets sont surtout des morceaux jamais retrouvés chez Deezer, donc sans identifiant : aucune version n'est cherchée pour eux, le décompte ne serait pas celui de la fiche).
    /// </summary>
    public static async Task<SubstitutionSearch?> ReadAsync(AdminPlaylistDetail detail, PlaylistContent? content, ITrackSubstitutions substitutions, CancellationToken ct)
    {
        IReadOnlyList<long> silent = detail.Row.Kind switch
        {
            PlaylistKind.Deezer => content?.SilentOriginals ?? [],
            PlaylistKind.Hand => [.. detail.Pool.Where(p => p.State == PreviewState.Silent).Select(p => p.DeezerTrackId)],
            _ => [],
        };
        return silent.Count == 0 ? null : await substitutions.PeekSearchAsync(silent, ct);
    }

    /// <summary>Il reste des titres à chercher et rien ne les cherche : « Actualiser » n'attend pas la pause ordinaire.</summary>
    public static bool IsStopped(SubstitutionSearch? search) => search is { Left: > 0, State: not SubstitutionSearchState.Running };

    public static AdminSilentSearchResponse? ToResponse(SubstitutionSearch? search) => search is null
        ? null
        : new AdminSilentSearchResponse(search.Replaced, search.WithoutVersion, search.Left, search.State switch
        {
            SubstitutionSearchState.Running => "running",
            SubstitutionSearchState.Done => "done",
            SubstitutionSearchState.Unavailable => "unavailable",
            SubstitutionSearchState.Stalled => "stalled",
            _ => "idle",
        }, search.Since);
}

internal static class AdminPlaylistsSteps
{
    /// <summary>La limite de lignes de la liste : le filtre texte et le regroupement par déposant sont faits par l'écran.</summary>
    public const int MaxRows = 1000;

    public static async Task<AdminPlaylistsLoaded> LoadAsync(
        IReadOnlyList<AdminPlaylistRow> rows, IReadOnlyDictionary<(Guid CreatorId, long PlaylistId), AdminPoolSnapshot> pools, IPlaylistSourceStore sources, ITrackSubstitutions substitutions,
        IPlaylistTitleMasks masks, CancellationToken ct)
    {
        var infos = await sources.FindAsync([.. rows.Where(r => PlaylistKind.HasSource(r.Kind)).Select(r => r.PlaylistId).Distinct()], ct);
        // Les muets d'un pool qui ont une version jouable n'en sont plus : la même lecture de la table que « Tes playlists », mais **sans rien écrire** (PeekAsync : pas de date de lecture touchée).
        var applied = await substitutions.PeekAsync([.. pools.Values.SelectMany(p => p.Members.Silent).Distinct()], ct);
        return new AdminPlaylistsLoaded(rows, infos, pools, applied, substitutions.InProgress(), await masks.AmongAsync([.. rows.Select(r => r.PlaylistId)], ct));
    }

    public static AdminPlaylistResponse ToResponse(AdminPlaylistRow row, AdminPlaylistsLoaded loaded, IReadOnlyDictionary<Guid, string> pseudos, DateTimeOffset now)
    {
        var info = PlaylistKind.HasSource(row.Kind) ? loaded.Infos.GetValueOrDefault(row.PlaylistId) : null;
        loaded.Pools.TryGetValue((row.CreatorId, row.PlaylistId), out var snapshot);
        PoolCounts? pooled = null;
        if (snapshot is not null && PlaylistKind.HasPool(row.Kind))
            pooled = PoolSubstitutions.AdjustOne(new PoolCounts(snapshot.Members.Drawable.Count, snapshot.Members.Silent.Count), snapshot.Members, loaded.Applied);
        var (announced, playable, silent) = PlaylistCounts.Resolve(row.Kind, info, pooled);

        var checkedAt = info?.CheckedAt ?? snapshot?.LastCheckedAt;
        var gone = info?.Gone ?? false;
        var searching = row.Kind == PlaylistKind.Deezer ? loaded.InProgress.DeezerPlaylists.Contains(row.PlaylistId) : snapshot?.Members.Silent.Any(loaded.InProgress.Titles.Contains) ?? false;
        var masked = loaded.MaskedTitles.Contains(row.PlaylistId);
        return new AdminPlaylistResponse(
            row.ChallengeId, row.Title, row.Kind, pseudos.GetValueOrDefault(row.CreatorId), row.CreatedAt, row.LastPlayedAt, row.LastActivityAt, row.Challenges, row.Sessions, row.Finished, row.Abandoned,
            announced, playable, silent, row.Replaced, row.SentSilent, checkedAt, info?.NextCheckAt, gone, PlaylistHealth.IsStale(info, now), searching,
            PlaylistHealth.IsProblem(gone, silent, searching), masked, ShownPlaylist.Of(row.Title, null, masked).Title);
    }
}

public static class ListAdminPlaylistsEndpoint
{
    public static async Task<AdminPlaylistsLoaded> LoadAsync(
        IPlaylistAdminQueries queries, IPlaylistSourceStore sources, ITrackSubstitutions substitutions, IPlaylistTitleMasks masks, CancellationToken ct) =>
        await AdminPlaylistsSteps.LoadAsync(await queries.ListAsync(AdminPlaylistsSteps.MaxRows, ct), await queries.ListPoolsAsync(ct), sources, substitutions, masks, ct);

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
    /// <param name="OriginReference">L'origine gardée par le défi (le lien Spotify) ; <c>null</c> pour une playlist Deezer ou faite à la main.</param>
    /// <param name="Silent">Les muets sans solution ; <c>null</c> si la liste de la playlist n'est pas en cache.</param>
    /// <param name="Content">La liste de la playlist en cache ; <c>null</c> sans cache, ou pour une playlist faite à la main.</param>
    public sealed record Loaded(
        AdminPlaylistDetail? Detail, AdminPlaylistsLoaded? Context, string? OriginReference = null, IReadOnlyList<UnavailableTrack>? Silent = null, SubstitutionSearch? Search = null,
        PlaylistContent? Content = null, IReadOnlyDictionary<long, bool>? Failures = null);

    public static async Task<Loaded> LoadAsync(
        int id, IPlaylistAdminQueries queries, IPlaylistSourceStore sources, ITrackSubstitutions substitutions, IPlaylistSource source, IChallengeStore challenges, PlaylistsRules rules,
        IPlaylistTitleMasks masks, CancellationToken ct)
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
        var context = await AdminPlaylistsSteps.LoadAsync([detail.Row], detail.Pool.Count == 0 ? new Dictionary<(Guid CreatorId, long PlaylistId), AdminPoolSnapshot>() : pool, sources, substitutions, masks, ct);
        var origin = (await challenges.PlaylistsOfCreatorAsync(detail.Row.CreatorId, ct)).FirstOrDefault(r => r.PlaylistId == detail.Row.PlaylistId)?.OriginReference;
        // Ouvrir une fiche n'appelle ni Deezer ni Spotify et n'écrit rien : seulement ce que le cache garde de la liste.
        var content = detail.Row.Kind == PlaylistKind.Hand ? null : await source.PeekAsync(detail.Row.PlaylistId, origin, rules.MaxPlaylistTracksRead, ct);
        var silent = SilentTracks(detail, content, context.Applied);
        return new Loaded(
            detail, WithCountsOf(content, context), origin, silent, await AdminSilentSearch.ReadAsync(detail, content, substitutions, ct), content,
            substitutions.PeekFailures(silent?.Select(t => t.DeezerTrackId).OfType<long>() ?? []));
    }

    /// <summary>Les compteurs de la fiche suivent la liste qu'elle montre : ceux de la dernière vérification peuvent dater d'une autre lecture. Sans liste, ils restent.</summary>
    private static AdminPlaylistsLoaded WithCountsOf(PlaylistContent? content, AdminPlaylistsLoaded context)
    {
        if (content is null || !context.Infos.TryGetValue(content.PlaylistId, out var info) || (content.Silent?.Count ?? content.LostTracks?.Count) is not { } silent)
            return context;
        return context with { Infos = new Dictionary<long, PlaylistSourceInfo> { [content.PlaylistId] = info with { AnnouncedTracks = content.AnnouncedTrackCount, PlayableTracks = content.Tracks.Count, SilentTracks = silent } } };
    }

    public static ProblemDetails Validate(Loaded loaded) => loaded.Detail is null ? PlaylistsProblems.ChallengeNotFound() : WolverineContinue.NoProblems;

    /// <summary>
    /// <c>GET /api/admin/playlists/{id}</c> : la fiche d'une playlist : ses compteurs, les morceaux de son défi le plus récent avec leur état (jouable, muet, remplacé) et son
    /// pool (playlist faite à la main, ou morceaux retrouvés d'une playlist Spotify) avec la version jouable de chaque muet qui en a une, et tous ses muets sans solution. N'appelle
    /// jamais Deezer ni Spotify et n'écrit rien. 404 <c>playlists.challenge_not_found</c>.
    /// </summary>
    [WolverineGet("/api/admin/playlists/{id}", OperationId = "getAdminPlaylist")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public static async Task<AdminPlaylistDetailResponse> Get([NotBody] Loaded loaded, IPlayerDirectory players, PlaylistsRules rules, TimeProvider time, CancellationToken ct)
    {
        var detail = loaded.Detail!;
        var summary = Summarize(loaded, await players.GetPseudosAsync([detail.Row.CreatorId], ct), time.GetUtcNow());
        var applied = loaded.Context!.Applied;

        var tracks = detail.Tracks.Select(t => new AdminChallengeTrackResponse(
            t.Position, t.Artist, t.Title, t.Substitution is not null ? "replaced" : t.SilentNotedAt is not null ? "silent" : "playable", KindName(t.Substitution), t.SilentNotedAt)).ToList();
        var pool = detail.Pool.Select(p =>
        {
            var replacement = p.State == PreviewState.Silent ? applied.GetValueOrDefault(p.DeezerTrackId) : null;
            var state = replacement is not null ? "replaced" : p.State switch { PreviewState.Playable => "playable", PreviewState.Silent => "silent", _ => "unknown" };
            return new AdminPoolTrackResponse(p.Artist, p.Title, state, p.AddedAt, p.CheckedAt, replacement?.ReplacementArtist, replacement?.ReplacementTitle, KindName(replacement?.Kind));
        }).ToList();
        return new AdminPlaylistDetailResponse(
            summary, tracks, pool, loaded.Silent?.Select(t => new AdminSilentTrackResponse(t.Artist, t.Title, Reason(loaded.Failures, t.DeezerTrackId))).ToList(), OriginUrl(detail.Row, loaded.OriginReference),
            AdminSilentSearch.ToResponse(loaded.Search), CompositionOf(loaded, summary, rules.MaxPlaylistTracksRead));
    }

    private static string? Reason(IReadOnlyDictionary<long, bool>? failures, long? deezerTrackId) =>
        deezerTrackId is not { } id ? "not_found" : failures is not null && failures.TryGetValue(id, out var refused) ? refused ? "refused" : "not_found" : null;

    /// <summary>De quoi faire tomber le compte juste ; rien ne se conclut d'une liste qui n'est pas en cache (piège 16).</summary>
    private static PlaylistComposition? CompositionOf(Loaded loaded, AdminPlaylistResponse summary, int maxTracksRead)
    {
        if (loaded.Silent is null || summary is not { Announced: { } announced, Playable: { } playable, Silent: { } silent })
            return null;
        var poolReplaced = loaded.Detail!.Pool.Count(p => p.State == PreviewState.Silent && loaded.Context!.Applied.ContainsKey(p.DeezerTrackId));
        return PlaylistComposition.Of(loaded.Content, poolReplaced, announced, announced - playable - silent, maxTracksRead);
    }

    /// <summary>Les compteurs, les dates et l'état de la playlist, les mêmes pour la fiche de l'admin et pour le diagnostic d'un signalement.</summary>
    internal static AdminPlaylistResponse Summarize(Loaded loaded, IReadOnlyDictionary<Guid, string> pseudos, DateTimeOffset now)
    {
        var summary = AdminPlaylistsSteps.ToResponse(loaded.Detail!.Row, loaded.Context!, pseudos, now);
        // Quand la liste est connue, « Muets » et « En problème » en découlent : le chiffre est toujours celui de l'onglet.
        if (loaded.Silent is { } known)
            summary = summary with { Silent = known.Count };
        // À la main, la taille est celle du pool : deux muets remplacés par la même version restent deux titres.
        if (loaded.Detail!.Row.Kind == PlaylistKind.Hand && loaded.Detail.Pool.Count > 0)
            summary = summary with { Announced = loaded.Detail.Pool.Count };
        // L'état de la carte et celui de la ligne sont le même, calculé sur les titres de la fiche.
        if (loaded.Search is { } search)
            summary = summary with { Searching = search.State == SubstitutionSearchState.Running };
        return summary with { Problem = PlaylistHealth.IsProblem(summary.Gone, summary.Silent, summary.Searching) };
    }

    /// <summary>
    /// Le lien de la playlist d'origine : celle de Deezer se reconstruit de son identifiant, celle d'une playlist convertie est le lien gardé par le défi, rendu seulement s'il mène bien au
    /// site de son service (https) : jamais un lien quelconque. Une playlist faite à la main n'en a pas.
    /// </summary>
    internal static string? OriginUrl(AdminPlaylistRow row, string? originReference) => row.Kind switch
    {
        PlaylistKind.Deezer => $"https://www.deezer.com/playlist/{row.PlaylistId.ToString(System.Globalization.CultureInfo.InvariantCulture)}",
        PlaylistKind.Hand => null,
        _ => PlaylistServices.PublicUrlOf(originReference),
    };

    /// <summary>Tous les muets sans solution de la playlist, pour la liste et l'export de la fiche : la même liste que le « i » du créateur (<see cref="UnavailableTracks"/>).</summary>
    private static IReadOnlyList<UnavailableTrack>? SilentTracks(AdminPlaylistDetail detail, PlaylistContent? content, IReadOnlyDictionary<long, SubstitutionInfo> applied) =>
        UnavailableTracks.Of(detail.Row.Kind, content, [.. detail.Pool.Select(p => new PooledTrack(p.DeezerTrackId, p.Artist, p.Title, p.State == PreviewState.Silent, p.SourceKey))], applied);

    private static string? KindName(SubstitutionKind? kind) => kind switch { SubstitutionKind.SameIsrc => "same_isrc", SubstitutionKind.CloseVersion => "close_version", _ => null };
}

/// <summary>L'issue d'une demande de relance d'admin.</summary>
public enum AdminRefreshOutcome { NotFound, Closed, TooSoon, Busy, Queued }

/// <param name="Service">Le service d'où vient la playlist.</param>
public sealed record AdminRefreshLoaded(AdminRefreshOutcome Outcome, IReadOnlyList<RefreshPlaylistSource> Messages, PlaylistService Service = PlaylistService.Deezer);

public static class RefreshAdminPlaylistEndpoint
{
    /// <summary>La pause entre deux relances d'une même playlist : la dernière vérification **aboutie** (une source qui n'a pas répondu ne compte pas) doit dater de plus que cela.</summary>
    public static readonly TimeSpan MinInterval = TimeSpan.FromMinutes(5);

    /// <summary>La même pause quand la recherche des versions jouables s'est arrêtée avant la fin : la relancer n'attend pas cinq minutes.</summary>
    public static readonly TimeSpan StoppedSearchInterval = TimeSpan.FromSeconds(30);

    public static async Task<AdminRefreshLoaded> LoadAsync(
        int id, IPlaylistAdminQueries queries, IChallengeStore challenges, IPlaylistSourceStore sources, IPoolAdditionStore pool, IPlaylistSource source, IPlaylistConversions conversions,
        ITrackSubstitutions substitutions, PlaylistsRules rules, PlaylistRefreshBacklog backlog, TimeProvider time, CancellationToken ct)
    {
        var detail = await queries.FindAsync(id, ct);
        if (detail is null)
            return new AdminRefreshLoaded(AdminRefreshOutcome.NotFound, []);
        var row = detail.Row;
        var now = time.GetUtcNow();
        var origin = (await challenges.PlaylistsOfCreatorAsync(row.CreatorId, ct)).FirstOrDefault(r => r.PlaylistId == row.PlaylistId)?.OriginReference;

        // Le service est fermé par son interrupteur : sa page ne serait pas lue, on le dit au lieu d'annoncer une vérification.
        if (PlaylistKind.IsConverted(row.Kind) && PlaylistServices.Of(origin) is var service && !conversions.IsOpen(service))
            return new AdminRefreshLoaded(AdminRefreshOutcome.Closed, [], service);

        var content = row.Kind == PlaylistKind.Deezer ? await source.PeekAsync(row.PlaylistId, origin, rules.MaxPlaylistTracksRead, ct) : null;
        var stopped = AdminSilentSearch.IsStopped(await AdminSilentSearch.ReadAsync(detail, content, substitutions, ct));
        var notAfter = now - (stopped ? StoppedSearchInterval : MinInterval);

        var wantsSource = PlaylistKind.HasSource(row.Kind);
        var wantsPool = PlaylistKind.HasPool(row.Kind);
        if (wantsSource && (await sources.FindAsync([row.PlaylistId], ct)).GetValueOrDefault(row.PlaylistId) is { } known && known.CheckedAt > notAfter)
            return new AdminRefreshLoaded(AdminRefreshOutcome.TooSoon, []);
        if (!wantsSource && detail.Pool.Max(p => p.CheckedAt) > notAfter)
            return new AdminRefreshLoaded(AdminRefreshOutcome.TooSoon, []);

        var reserved = backlog.TryReserve(wantsSource && wantsPool ? 2 : 1, rules.RefreshQueueMax);
        var needed = wantsSource && wantsPool ? 2 : 1;
        if (reserved < needed)
        {
            backlog.Release(reserved);
            return new AdminRefreshLoaded(AdminRefreshOutcome.Busy, []);
        }

        List<RefreshPlaylistSource> messages = [];
        try
        {
            if (wantsSource)
            {
                if (await sources.ForceClaimAsync(row.PlaylistId, now, notAfter, ct))
                    messages.Add(new RefreshPlaylistSource(row.PlaylistId, Warm: row.Kind == PlaylistKind.Deezer, OriginReference: origin, Forced: true));
                else
                {
                    backlog.Release(reserved);
                    return new AdminRefreshLoaded(AdminRefreshOutcome.TooSoon, []);
                }
            }

            if (wantsPool)
            {
                // Tous les morceaux du pool, sans attendre qu'ils soient périmés.
                var ids = await pool.ClaimPreviewChecksAsync(row.CreatorId, row.PlaylistId, now.AddMinutes(1), now, ct);
                if (ids.Count > 0)
                    messages.Add(new RefreshPlaylistSource(row.PlaylistId, Pool: new PoolPreviewCheck(row.CreatorId, ids, PlaylistKind.SubstitutionOriginOf(row.Kind)), Forced: true));
            }
        }
        catch
        {
            backlog.Release(reserved);
            throw;
        }

        // Les places réservées en trop (un pool vide) sont rendues.
        backlog.Release(reserved - messages.Count);
        // Un pool sans morceau à vérifier : rien à faire, la demande n'est pas un échec.
        return new AdminRefreshLoaded(AdminRefreshOutcome.Queued, messages);
    }

    public static ProblemDetails Validate(AdminRefreshLoaded loaded) => loaded.Outcome switch
    {
        AdminRefreshOutcome.NotFound => PlaylistsProblems.ChallengeNotFound(),
        AdminRefreshOutcome.Closed => PlaylistsProblems.SourceClosed(loaded.Service),
        AdminRefreshOutcome.TooSoon => PlaylistsProblems.RefreshTooSoon(),
        AdminRefreshOutcome.Busy => PlaylistsProblems.RefreshBusy(),
        _ => WolverineContinue.NoProblems,
    };

    /// <summary>
    /// <c>POST /api/admin/playlists/{id}/refresh</c> : relance, sans attendre sa prochaine échéance, la vérification de cette seule playlist (sa source Deezer ou Spotify, et
    /// les extraits de son pool s'il en a un) ; ses muets pas encore cherchés repartent en file. Ne change rien d'autre : les remplacements ne se pilotent pas. Mise en file, le
    /// résultat se voit à la relecture de la fiche. 404 <c>playlists.challenge_not_found</c>, 409 <c>playlists.apple_music_closed</c> (service fermé par son interrupteur), 429 <c>playlists.refresh_too_soon</c> (vérifiée il y a moins de 5 minutes, ou de 30
    /// secondes quand la recherche des muets s'est arrêtée avant la fin), 503 <c>playlists.refresh_busy</c> (file pleine).
    /// </summary>
    [WolverinePost("/api/admin/playlists/{id}/refresh", OperationId = "refreshAdminPlaylist")]
    [EmptyResponse]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status503ServiceUnavailable)]
    public static OutgoingMessages Post([NotBody] AdminRefreshLoaded loaded)
    {
        var messages = new OutgoingMessages();
        foreach (var message in loaded.Messages)
            messages.Add(message);
        return messages;
    }
}

/// <summary>Une vérification du journal d'une playlist (le résumé du tableau de l'historique).</summary>
/// <param name="Scope"><c>source</c> (la playlist chez Deezer ou Spotify) ou <c>pool</c> (les extraits et la liste stockés chez nous).</param>
/// <param name="Forced">Demandée par l'admin (« Actualiser »).</param>
/// <param name="ChangedTracks">Le nombre de morceaux dont l'état a changé (le détail est dans la ligne).</param>
public sealed record AdminRefreshRunResponse(
    long Id, DateTimeOffset At, string Scope, bool Forced, bool Gone, int? AnnouncedBefore, int? AnnouncedAfter, int? PlayableBefore, int? PlayableAfter, int? SilentBefore,
    int? SilentAfter, int ChangedTracks);

public sealed record AdminPlaylistHistoryResponse(IReadOnlyList<AdminRefreshRunResponse> Runs);

/// <param name="Kind"><c>added</c>, <c>removed</c>, <c>turned_silent</c> ou <c>playable_again</c>.</param>
public sealed record AdminRefreshChangeResponse(string Artist, string Title, string Kind, string? ReplacementArtist, string? ReplacementTitle);

public sealed record AdminRefreshRunDetailResponse(AdminRefreshRunResponse Run, IReadOnlyList<AdminRefreshChangeResponse> Changes);

internal static class AdminHistoryMapping
{
    public static AdminRefreshRunResponse ToResponse(RefreshRunRow r) => new(
        r.Id, r.At, r.Scope == RefreshScope.Source ? "source" : "pool", r.Forced, r.Gone, r.AnnouncedBefore, r.AnnouncedAfter, r.PlayableBefore, r.PlayableAfter, r.SilentBefore, r.SilentAfter,
        r.ChangeCount);
}

public static class GetAdminPlaylistHistoryEndpoint
{
    /// <summary>Les lignes rendues au plus : le journal garde 180 jours, un historique plus long que cela ne se lit pas d'un coup.</summary>
    public const int MaxRuns = 200;

    public sealed record Loaded(bool Found, IReadOnlyList<RefreshRunRow> Runs);

    public static async Task<Loaded> LoadAsync(int id, IPlaylistAdminQueries queries, CancellationToken ct)
    {
        var playlistId = await queries.PlaylistIdOfAsync(id, ct);
        return playlistId is null ? new Loaded(false, []) : new Loaded(true, await queries.ListRunsAsync(playlistId.Value, MaxRuns, ct));
    }

    public static ProblemDetails Validate(Loaded loaded) => loaded.Found ? WolverineContinue.NoProblems : PlaylistsProblems.ChallengeNotFound();

    /// <summary>
    /// <c>GET /api/admin/playlists/{id}/history</c> : le journal de la playlist, la vérification la plus récente d'abord (200 au plus) : ce qui a changé à chaque vérification
    /// (taille, jouables, muets, playlist disparue, morceaux du pool), sans le détail des morceaux. Une vérification qui ne change rien n'y figure pas. 404 <c>playlists.challenge_not_found</c>.
    /// </summary>
    [WolverineGet("/api/admin/playlists/{id}/history", OperationId = "getAdminPlaylistHistory")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public static AdminPlaylistHistoryResponse Get([NotBody] Loaded loaded) => new([.. loaded.Runs.Select(AdminHistoryMapping.ToResponse)]);
}

public static class GetAdminPlaylistRunEndpoint
{
    public sealed record Loaded((RefreshRunRow Run, IReadOnlyList<RefreshChangeEntry> Changes)? Found);

    public static async Task<Loaded> LoadAsync(int id, long runId, IPlaylistAdminQueries queries, CancellationToken ct)
    {
        var playlistId = await queries.PlaylistIdOfAsync(id, ct);
        return new Loaded(playlistId is null ? null : await queries.FindRunAsync(playlistId.Value, runId, ct));
    }

    public static ProblemDetails Validate(Loaded loaded) => loaded.Found is null ? PlaylistsProblems.ChallengeNotFound() : WolverineContinue.NoProblems;

    /// <summary>
    /// <c>GET /api/admin/playlists/{id}/history/{runId}</c> : une ligne du journal avec ses morceaux (ajoutés, retirés, devenus muets, redevenus jouables, remplacés, sans version), artiste et titre seulement.
    /// 404 <c>playlists.challenge_not_found</c> (playlist inconnue, ou ligne d'une autre playlist).
    /// </summary>
    [WolverineGet("/api/admin/playlists/{id}/history/{runId}", OperationId = "getAdminPlaylistRun")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public static AdminRefreshRunDetailResponse Get([NotBody] Loaded loaded)
    {
        var (run, changes) = loaded.Found!.Value;
        return new AdminRefreshRunDetailResponse(
            AdminHistoryMapping.ToResponse(run),
            [.. changes.Select(c => new AdminRefreshChangeResponse(c.Artist, c.Title, c.Kind switch
            {
                RefreshChangeKind.Added => "added",
                RefreshChangeKind.Removed => "removed",
                RefreshChangeKind.TurnedSilent => "turned_silent",
                RefreshChangeKind.Replaced => "replaced",
                RefreshChangeKind.NoVersion => "no_version",
                _ => "playable_again",
            }, c.ReplacementArtist, c.ReplacementTitle))]);
    }
}
