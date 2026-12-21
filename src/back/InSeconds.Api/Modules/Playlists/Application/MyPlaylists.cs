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
/// <param name="AnnouncedTracks">Pour une playlist Deezer : le nombre de morceaux que Deezer annonçait à la dernière lecture ou vérification ; <c>null</c> tant qu'on ne l'a pas lu, et pour les autres.</param>
/// <param name="TruncatedAt">Quand <paramref name="AnnouncedTracks"/> dépasse le plafond de lecture : ce plafond (seuls les premiers morceaux sont lus) ; <c>null</c> sinon.</param>
/// <param name="Gone">Deezer a dit que la playlist n'existe plus ou n'est plus publique.</param>
/// <param name="SeenTracks">Combien de morceaux distincts ce créateur a déjà tirés sur cette playlist.</param>
/// <param name="PlayableTracks">Combien de morceaux jouables elle avait à son dernier tirage (le « sur N » de « N / M vus ») ; <c>null</c> si inconnu.</param>
/// <param name="NewTracks">Combien de titres Deezer annonce de plus qu'à son dernier tirage ; <c>null</c> s'il n'y en a pas de nouveau (ou si on ne peut pas le dire).</param>
public sealed record MyPlaylistResponse(
    string Code, string Title, string? CoverUrl, string Kind, DateTimeOffset LastActivityAt, int? AnnouncedTracks = null, int? TruncatedAt = null, bool Gone = false,
    int SeenTracks = 0, int? PlayableTracks = null, int? NewTracks = null);

/// <param name="Refreshing">Combien de vérifications viennent d'être mises en file à cette ouverture : la liste se relit une fois dans quelques secondes pour les voir.</param>
public sealed record MyPlaylistsResponse(IReadOnlyList<MyPlaylistResponse> Playlists, int Refreshing = 0);

/// <param name="Allowed">Le joueur a le droit testeur.</param>
/// <param name="Infos">Ce que l'on sait de ses playlists Deezer (taille, accessibilité).</param>
/// <param name="Claimed">Les playlists Deezer dont la vérification vient d'être mise en file.</param>
/// <param name="Warm">Parmi elles, celles dont le cache est aussi réchauffé (les plus récemment jouées, <c>Playlists:WarmOnOpenMax</c>).</param>
/// <param name="PoolChecks">Les vérifications d'extraits mises en file pour les pools stockés chez nous (playlist faite à la main, morceaux retrouvés d'une playlist Spotify).</param>
public sealed record MyPlaylistsLoaded(
    bool Allowed, IReadOnlyList<MyPlaylistRow> Rows, IReadOnlyDictionary<long, PlaylistSourceInfo> Infos, IReadOnlyList<long> Claimed, IReadOnlySet<long>? Warm = null,
    IReadOnlyList<RefreshPlaylistSource>? PoolChecks = null);

public static class MyPlaylistsEndpoint
{
    public static async Task<MyPlaylistsLoaded> LoadAsync(
        ICurrentPlayer current, IPlayerPermissions permissions, IChallengeStore store, IPlaylistSourceStore sources, IPoolAdditionStore pool, PlaylistsRules rules,
        PlaylistRefreshBacklog backlog, TimeProvider time, CancellationToken ct)
    {
        var playerId = current.PlayerId!.Value;
        if (!await permissions.HasAsync(playerId, PlayerPermissionKeys.Tester, ct))
            return new MyPlaylistsLoaded(false, [], new Dictionary<long, PlaylistSourceInfo>(), []);

        var rows = await store.PlaylistsOfCreatorAsync(playerId, ct);
        var deezerIds = rows.Where(r => r.Kind == "deezer").Select(r => r.PlaylistId).ToList();
        var infos = await sources.FindAsync(deezerIds, ct);

        // Les vérifier en arrière-plan : celles dont la dernière vérification est ancienne, les plus anciennes d'abord, au plus RefreshOnOpenMax, et seulement
        // sous le plafond de la file. Ce que la vérification trouve se voit à la prochaine relecture de la liste (le front relit toutes les 60 s tant qu'il est là).
        var claimed = await PlaylistRefreshClaims.ClaimAsync(deezerIds, rules.RefreshOnOpenMax, sources, rules, backlog, time, ct);

        // Les plus récemment jouées (les lignes viennent de la plus active) : leur liste est aussi relue si son cache a expiré, avant que le joueur n'appuie sur ▶.
        var warm = rows.Where(r => r.Kind == "deezer").Take(rules.WarmOnOpenMax).Select(r => r.PlaylistId).ToHashSet();

        // Les pools stockés chez nous : les extraits jamais vérifiés ou vérifiés il y a longtemps (un titre devenu muet n'est plus tiré, un redevenu jouable revient).
        var poolIds = rows.Where(r => r.Kind is "hand" or "spotify").Select(r => r.PlaylistId).ToList();
        var poolChecks = await PoolPreviewChecks.ClaimAsync(playerId, poolIds, rules.RefreshOnOpenMax, pool, rules, backlog, time, ct);

        return new MyPlaylistsLoaded(true, rows, infos, claimed, warm, poolChecks);
    }

    public static ProblemDetails Validate(MyPlaylistsLoaded loaded) => loaded.Allowed ? WolverineContinue.NoProblems : PlaylistsProblems.NotAllowed();

    /// <summary>
    /// <c>GET /api/playlists/mine</c> : les playlists que ce créateur a déjà mises en défi, une ligne par playlist (titre, image, origine, dernière activité, et pour
    /// une playlist Deezer son nombre de titres, l'avertissement « plus longue que le plafond » et si elle a disparu), de la plus récente à la moins récente, pour
    /// les rejouer sans recoller le lien (droit testeur). Met en file la vérification des playlists Deezer dont la dernière date de plus de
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
            var info = r.Kind == "deezer" ? loaded.Infos.GetValueOrDefault(r.PlaylistId) : null;
            var announced = info?.AnnouncedTracks;
            // De nouveaux titres : Deezer en annonce plus qu'au dernier tirage de ce créateur (la vérification silencieuse met la taille à jour, un tirage la remet à zéro).
            // Les deux tailles sont plafonnées à la lecture : ce qui dépasse le plafond n'est jamais lu, ce n'est pas un titre qu'on peut jouer de plus.
            int? fresh = null;
            if (announced is { } now && r.AnnouncedAtDraw is { } atDraw)
            {
                var gained = Math.Min(now, rules.MaxPlaylistTracksRead) - Math.Min(atDraw, rules.MaxPlaylistTracksRead);
                fresh = gained > 0 ? gained : null;
            }
            return new MyPlaylistResponse(
                r.Code, r.Title, r.CoverUrl, r.Kind, r.LastActivityAt, announced, announced > rules.MaxPlaylistTracksRead ? rules.MaxPlaylistTracksRead : null, info?.Gone ?? false,
                r.SeenTracks, r.PlayableTracks, fresh);
        }).ToList();

        var messages = new OutgoingMessages();
        foreach (var id in loaded.Claimed)
            messages.Add(new RefreshPlaylistSource(id, loaded.Warm?.Contains(id) == true));
        foreach (var check in loaded.PoolChecks ?? [])
            messages.Add(check);
        return (new MyPlaylistsResponse(playlists, loaded.Claimed.Count), messages);
    }
}
