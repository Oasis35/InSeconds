using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.Infrastructure.RateLimiting;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Wolverine;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Playlists.Application;

/// <summary>
/// Une playlist déjà utilisée par ce créateur. <paramref name="Code"/> est celui de son défi le plus récent : c'est lui qu'on tire de nouveau (« Tirer 5 autres »),
/// ce qui crée un nouveau défi sur la même playlist. Rien qui identifie un morceau (piège 31).
/// </summary>
/// <param name="Kind"><c>deezer</c>, <c>spotify</c> ou <c>hand</c> (faite à la main).</param>
/// <param name="AnnouncedTracks">Le nombre de morceaux que le service d'origine annonçait à la dernière lecture ou vérification (Spotify : les morceaux lus, 100 au plus ; faite à la main : les morceaux du pool) ; <c>null</c> tant qu'on ne l'a pas lu.</param>
/// <param name="TruncatedAt">Quand <paramref name="AnnouncedTracks"/> dépasse le plafond de lecture : ce plafond (seuls les premiers morceaux sont lus) ; <c>null</c> sinon.</param>
/// <param name="Gone">Deezer a dit que la playlist n'existe plus ou n'est plus publique.</param>
/// <param name="SeenTracks">Combien de morceaux distincts ce créateur a déjà tirés sur cette playlist.</param>
/// <param name="PlayableTracks">Combien de morceaux jouables elle avait à son dernier tirage (le « sur N » de « N / M vus ») ; <c>null</c> si inconnu.</param>
/// <param name="NewTracks">Combien de titres **jouables** la playlist a gagnés depuis son dernier tirage (une version jouable trouvée pour un titre muet n'en est pas un) ; <c>null</c> s'il n'y en a pas de nouveau (ou si on ne peut pas le dire).</param>
/// <param name="CurrentPlayableTracks">Combien de titres jouables (avec extrait) la playlist a aujourd'hui, d'après la dernière lecture (Deezer, Spotify converti) ou l'état de son pool (faite à la main) ; <c>null</c> tant qu'on ne l'a pas lue.</param>
/// <param name="SentSilentTracks">Combien de titres du défi le plus récent de cette playlist (celui qu'on a envoyé) Deezer a dit sans extrait : les joueurs le passent. 0 s'il n'y en a pas.</param>
/// <param name="SilentTracks">Combien de titres sont muets (sans extrait chez Deezer : jamais tirés) ; <c>null</c> tant qu'on ne l'a pas lue.</param>
public sealed record MyPlaylistResponse(
    string Code, string Title, string? CoverUrl, string Kind, DateTimeOffset LastActivityAt, int? AnnouncedTracks = null, int? TruncatedAt = null, bool Gone = false,
    int SeenTracks = 0, int? PlayableTracks = null, int? NewTracks = null, int? CurrentPlayableTracks = null, int? SilentTracks = null, int SentSilentTracks = 0);

/// <param name="Refreshing">Combien de vérifications viennent d'être mises en file à cette ouverture : la liste se relit une fois dans quelques secondes pour les voir.</param>
/// <param name="Imports">Les playlists en préparation (ou dont la préparation a échoué), de la plus récente à la moins récente.</param>
/// <param name="AppleMusicOpen">Une playlist Apple Music peut être ajoutée (<c>Catalogue:AppleMusic:Enabled</c>).</param>
public sealed record MyPlaylistsResponse(IReadOnlyList<MyPlaylistResponse> Playlists, int Refreshing = 0, IReadOnlyList<PlaylistImportResponse>? Imports = null, bool AppleMusicOpen = false);

/// <param name="Allowed">Le joueur a l'accès au mode.</param>
/// <param name="Infos">Ce que l'on sait de ses playlists lues chez un service (taille, compteurs, accessibilité).</param>
/// <param name="Claimed">Les playlists (Deezer, Spotify) dont la vérification vient d'être mise en file.</param>
/// <param name="Warm">Parmi elles, celles dont le cache est aussi réchauffé (les plus récemment jouées, <c>Playlists:WarmOnOpenMax</c>).</param>
/// <param name="PoolChecks">Les vérifications d'extraits mises en file pour les pools stockés chez nous (playlist faite à la main, morceaux retrouvés d'une playlist Spotify).</param>
public sealed record MyPlaylistsLoaded(
    bool Allowed, IReadOnlyList<MyPlaylistRow> Rows, IReadOnlyDictionary<long, PlaylistSourceInfo> Infos, IReadOnlyList<long> Claimed, IReadOnlySet<long>? Warm = null,
    IReadOnlyList<RefreshPlaylistSource>? PoolChecks = null, IReadOnlyDictionary<long, string>? Origins = null, IReadOnlyDictionary<long, PoolCounts>? PoolCounts = null,
    IReadOnlyList<PlaylistImportResponse>? Imports = null, bool AppleMusicOpen = false);

public static class MyPlaylistsEndpoint
{
    public static async Task<MyPlaylistsLoaded> LoadAsync(
        ICurrentPlayer current, PlaylistsAccess playlistsAccess, IChallengeStore store, IPlaylistSourceStore sources, IPoolAdditionStore pool, ITrackSubstitutions substitutions,
        PlaylistsRules rules, PlaylistRefreshBacklog backlog, TimeProvider time, IPlaylistImportStore imports, IPlaylistConversions conversions, IPlaylistTitleMasks masks, CancellationToken ct)
    {
        var playerId = current.PlayerId!.Value;
        if (!await playlistsAccess.AllowsAsync(playerId, ct))
            return new MyPlaylistsLoaded(false, [], new Dictionary<long, PlaylistSourceInfo>(), []);

        // Avant les playlists : une préparation qui finit entre les deux lectures se voit deux fois un instant, au lieu de manquer des deux listes.
        var preparing = await PlaylistImportResponse.ListAsync(playerId, imports, conversions, time, ct);
        var own = await store.PlaylistsOfCreatorAsync(playerId, ct);
        var masked = await masks.AmongAsync([.. own.Select(r => r.PlaylistId)], ct);
        // Le créateur voit ce que voient ses amis : un titre masqué par l'admin l'est aussi ici.
        var rows = own.Select(r =>
        {
            var shown = ShownPlaylist.Of(r.Title, r.CoverUrl, masked.Contains(r.PlaylistId));
            return r with { Title = shown.Title, CoverUrl = shown.CoverUrl };
        }).ToList();
        // Toute playlist lue chez un service (Deezer, Spotify) est vérifiée ; une playlist faite à la main n'a que son pool.
        var sourceRows = rows.Where(r => PlaylistKind.HasSource(r.Kind)).ToList();
        var deezerIds = sourceRows.Select(r => r.PlaylistId).ToList();
        var origins = sourceRows.Where(r => r.OriginReference is not null).ToDictionary(r => r.PlaylistId, r => r.OriginReference!);
        var infos = await sources.FindAsync(deezerIds, ct);

        // Les vérifier en arrière-plan : celles dont la dernière vérification est ancienne, les plus anciennes d'abord, au plus RefreshOnOpenMax, et seulement
        // sous le plafond de la file. Ce que la vérification trouve se voit à la prochaine relecture de la liste (le front relit toutes les 60 s tant qu'il est là).
        var claimed = await PlaylistRefreshClaims.ClaimAsync(deezerIds, rules.RefreshOnOpenMax, sources, rules, backlog, time, ct);

        // Les plus récemment jouées (les lignes viennent de la plus active) : leur liste est aussi relue si son cache a expiré, avant que le joueur n'appuie sur ▶.
        var warm = rows.Where(r => r.Kind == PlaylistKind.Deezer).Take(rules.WarmOnOpenMax).Select(r => r.PlaylistId).ToHashSet();

        // Les pools stockés chez nous : les extraits jamais vérifiés ou vérifiés il y a longtemps (un titre devenu muet n'est plus tiré, un redevenu jouable revient).
        var pools = rows.Where(r => PlaylistKind.HasPool(r.Kind)).ToDictionary(r => r.PlaylistId, r => PlaylistKind.SubstitutionOriginOf(r.Kind));
        var poolChecks = await PoolPreviewChecks.ClaimAsync(playerId, pools, rules.RefreshOnOpenMax, pool, rules, backlog, time, ct);

        // Les muets qui ont une version jouable n'en sont plus : « Que faire ? » ne compte que ce qui reste sans solution.
        var poolCounts = await PoolSubstitutions.AdjustCountsAsync(await pool.CountByPlaylistAsync(playerId, ct), playerId, pool, substitutions, ct);

        return new MyPlaylistsLoaded(true, rows, infos, claimed, warm, poolChecks, origins, poolCounts, preparing, conversions.IsOpen(PlaylistService.AppleMusic));
    }

    public static ProblemDetails Validate(MyPlaylistsLoaded loaded) => loaded.Allowed ? WolverineContinue.NoProblems : PlaylistsProblems.NotAllowed();

    /// <summary>
    /// <c>GET /api/playlists/mine</c> : les playlists que ce créateur a déjà mises en défi, une ligne par playlist (titre, image, origine, dernière activité, et pour
    /// une playlist Deezer son nombre de titres, l'avertissement « plus longue que le plafond » et si elle a disparu), de la plus récente à la moins récente, pour
    /// les rejouer sans recoller le lien (accès au mode). Met en file la vérification des playlists Deezer dont la dernière date de plus de
    /// <c>Playlists:RefreshOnOpenAfterSeconds</c>, sans attendre son résultat. 403 <c>playlists.not_allowed</c>.
    /// </summary>
    [Authorize]
    [WolverineGet("/api/playlists/mine", OperationId = "getMyPlaylists")]
    [EnableRateLimiting(RateLimitPolicies.PlaylistsRead)]
    [ProducesResponseType<MyPlaylistsResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    public static (MyPlaylistsResponse, OutgoingMessages) Get([NotBody] MyPlaylistsLoaded loaded, PlaylistsRules rules)
    {
        var playlists = loaded.Rows.Select(r =>
        {
            var info = PlaylistKind.HasSource(r.Kind) ? loaded.Infos.GetValueOrDefault(r.PlaylistId) : null;
            var pooled = PlaylistKind.HasPool(r.Kind) ? loaded.PoolCounts?.GetValueOrDefault(r.PlaylistId) : null;
            var (announced, currentPlayable, silent) = PlaylistCounts.Resolve(r.Kind, info, pooled);
            // De nouveaux titres : des titres **jouables** de plus qu'au dernier tirage de ce créateur (la vérification met le compte à jour, un tirage le remet à zéro).
            // Un titre annoncé mais muet n'est pas un titre qu'on peut jouer de plus : il ne compte pas. Une version jouable trouvée depuis pour un muet non plus : la
            // playlist n'a pas grandi, le compte ne dépasse donc jamais ce que le service annonce de plus (dans la part qu'on lit).
            int? fresh = null;
            if (currentPlayable is { } now && r.PlayableTracks is { } atDraw)
            {
                var gained = now - atDraw;
                if (announced is { } size && r.AnnouncedAtDraw is { } sizeAtDraw)
                    gained = Math.Min(gained, Math.Min(size, rules.MaxPlaylistTracksRead) - Math.Min(sizeAtDraw, rules.MaxPlaylistTracksRead));
                fresh = gained > 0 ? gained : null;
            }
            return new MyPlaylistResponse(
                r.Code, r.Title, r.CoverUrl, r.Kind, r.LastActivityAt, announced, r.Kind == PlaylistKind.Deezer && announced > rules.MaxPlaylistTracksRead ? rules.MaxPlaylistTracksRead : null, info?.Gone ?? false,
                r.SeenTracks, r.PlayableTracks, fresh, currentPlayable, silent, r.SentSilentTracks);
        }).ToList();

        var messages = new OutgoingMessages();
        foreach (var id in loaded.Claimed)
            messages.Add(new RefreshPlaylistSource(id, loaded.Warm?.Contains(id) == true, OriginReference: loaded.Origins?.GetValueOrDefault(id)));
        foreach (var check in loaded.PoolChecks ?? [])
            messages.Add(check);
        return (new MyPlaylistsResponse(playlists, loaded.Claimed.Count, loaded.Imports ?? [], loaded.AppleMusicOpen), messages);
    }
}
