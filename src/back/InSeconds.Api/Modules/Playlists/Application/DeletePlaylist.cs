using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.Infrastructure.RateLimiting;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Playlists.Application;

// Supprimer une playlist de « Tes playlists » : le créateur efface ses défis sur elle (et avec eux les parties des amis sur ces liens), ses morceaux ajoutés à la main, et le journal d'une playlist
// faite à la main. La part sans joueur d'une playlist lue chez un service (taille, muets, journal des vérifications) est gardée pour l'admin quand plus aucun défi, d'aucun créateur, ne s'en sert ;
// elle est effacée par l'admin ou par la purge de nuit (PlaylistsRules.DeletedRetentionDays). Voir .claude/rules/back/playlists.md.

/// <summary>Ce que supprimer une playlist emporterait chez d'autres joueurs, pour l'avertissement : tout à zéro, la suppression ne dérange personne.</summary>
/// <param name="LinksPlayed">Les liens de défi de cette playlist déjà joués par des amis.</param>
/// <param name="GroupChallenges">Les défis proposés à un groupe encore actifs.</param>
/// <param name="FriendSessions">Les parties des amis, effacées avec leurs scores.</param>
public sealed record PlaylistDeletionImpactResponse(int LinksPlayed, int GroupChallenges, int FriendSessions);

internal static class DeletionAccess
{
    /// <summary>Le premier refus, ou <c>null</c> : accès au mode, défi du joueur (quel que soit l'origine de la playlist).</summary>
    public static ProblemDetails? Refusal(PoolAccess access) => access switch
    {
        { Allowed: false } => PlaylistsProblems.NotAllowed(),
        { Challenge: null } => PlaylistsProblems.ChallengeNotFound(),
        _ => null,
    };
}

/// <param name="Access">Le droit et le défi (<c>null</c> : inconnu, ou d'un autre joueur).</param>
/// <param name="Impact">Ce que la suppression emporterait chez les autres, seulement si l'accès est accordé.</param>
public sealed record PlaylistDeletionLoaded(PoolAccess Access, DeletionImpact Impact);

public static class GetPlaylistDeletionImpactEndpoint
{
    public static async Task<PlaylistDeletionLoaded> LoadAsync(
        string code, ICurrentPlayer current, PlaylistsAccess playlistsAccess, IChallengeStore store, TimeProvider time, CancellationToken ct)
    {
        var access = await PoolAccessLoader.LoadAsync(code, current, playlistsAccess, store, ct);
        var impact = DeletionAccess.Refusal(access) is null
            ? await store.DeletionImpactAsync(access.PlayerId, access.Challenge!.PlaylistId, time.GetUtcNow(), ct)
            : new DeletionImpact(0, 0, 0);
        return new PlaylistDeletionLoaded(access, impact);
    }

    public static ProblemDetails Validate(PlaylistDeletionLoaded loaded) => DeletionAccess.Refusal(loaded.Access) ?? WolverineContinue.NoProblems;

    /// <summary>
    /// <c>GET /api/playlists/{code}/deletion</c> : ce que supprimer la playlist de ce défi emporterait chez d'autres joueurs (liens déjà joués par des amis, défis de groupe encore actifs, parties des amis),
    /// pour que l'écran avertisse avant de supprimer. Réservé à son créateur (accès au mode). Lecture seule, aucun appel chez Deezer. 403 <c>playlists.not_allowed</c>, 404
    /// <c>playlists.challenge_not_found</c> (défi inconnu ou d'un autre).
    /// </summary>
    [Authorize]
    [WolverineGet("/api/playlists/{code}/deletion", OperationId = "getPlaylistDeletionImpact")]
    [EnableRateLimiting(RateLimitPolicies.PlaylistsRead)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    public static PlaylistDeletionImpactResponse Get([NotBody] PlaylistDeletionLoaded loaded) =>
        new(loaded.Impact.LinksPlayed, loaded.Impact.ActiveGroupChallenges, loaded.Impact.FriendSessions);
}

public static class DeletePlaylistEndpoint
{
    public static async Task<PoolAccess> LoadAsync(string code, ICurrentPlayer current, PlaylistsAccess playlistsAccess, IChallengeStore store, CancellationToken ct)
    {
        var access = await PoolAccessLoader.LoadAsync(code, current, playlistsAccess, store, ct);
        // Une création simultanée du même créateur (double geste) se suit : le verrou se relâche avec la transaction.
        if (DeletionAccess.Refusal(access) is null)
            await store.LockCreatorAsync(access.PlayerId, ct);
        return access;
    }

    public static ProblemDetails Validate(PoolAccess access) => DeletionAccess.Refusal(access) ?? WolverineContinue.NoProblems;

    /// <summary>
    /// <c>DELETE /api/playlists/{code}</c> : supprime la playlist de ce défi pour son créateur (accès au mode) : tous ses défis sur cette playlist (morceaux, parties des amis et défis de groupe avec), ses
    /// morceaux ajoutés à la main et, pour une playlist faite à la main, son journal. Les liens partagés cessent de marcher. La part sans joueur d'une playlist lue chez un service est gardée pour l'admin quand
    /// plus aucun défi ne s'en sert. Les défis des autres créateurs sur la même playlist ne bougent pas. 204 ; 403 <c>playlists.not_allowed</c>, 404 <c>playlists.challenge_not_found</c> (défi inconnu, déjà supprimé,
    /// ou d'un autre joueur).
    /// </summary>
    [Authorize]
    [WolverineDelete("/api/playlists/{code}", OperationId = "deletePlaylist")]
    [EmptyResponse]
    [EnableRateLimiting(RateLimitPolicies.PlaylistsWrite)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    public static async Task Delete(
        [NotBody] PoolAccess access, IChallengeStore store, IPoolAdditionStore additions, IRefreshJournal journal, IPlaylistSourceStore sources, TimeProvider time, CancellationToken ct)
    {
        var challenge = access.Challenge!;
        await store.DeleteOfCreatorAsync(access.PlayerId, challenge.PlaylistId, ct);
        await additions.DeleteOfCreatorAsync(access.PlayerId, challenge.PlaylistId, ct);
        if (challenge.HandMade)
            await journal.DeleteOfPlaylistAsync(challenge.PlaylistId, ct);
        else
            await sources.MarkDeletedAsync(challenge.PlaylistId, challenge.PlaylistTitle, PlaylistServices.Of(challenge.OriginReference), time.GetUtcNow(), ct);
    }
}

/// <param name="PurgeAt">Quand la purge de nuit l'effacera si l'admin ne l'a pas fait avant.</param>
public sealed record AdminDeletedPlaylistResponse(
    long PlaylistId, string? Title, string Kind, DateTimeOffset DeletedAt, DateTimeOffset PurgeAt, int? Announced, int? Playable, int? Silent);

public sealed record AdminDeletedPlaylistsResponse(IReadOnlyList<AdminDeletedPlaylistResponse> Playlists);

public static class ListAdminDeletedPlaylistsEndpoint
{
    /// <summary>
    /// <c>GET /api/admin/playlists/deleted</c> : les playlists que leur dernier créateur a supprimées et que l'on garde pour l'admin (la plus récemment supprimée d'abord) : le nom, l'origine, la date, la
    /// taille et les compteurs de la dernière lecture. **Aucun joueur** : ni pseudo, ni code de lien, ni parties. Lecture seule.
    /// </summary>
    [WolverineGet("/api/admin/playlists/deleted", OperationId = "listAdminDeletedPlaylists")]
    public static async Task<AdminDeletedPlaylistsResponse> Get(IPlaylistSourceStore sources, CancellationToken ct) =>
        new([.. (await sources.ListDeletedAsync(ct)).Select(d => new AdminDeletedPlaylistResponse(
            d.PlaylistId, d.Title, d.Kind, d.DeletedAt, d.DeletedAt.AddDays(PlaylistsRules.DeletedRetentionDays), d.AnnouncedTracks, d.PlayableTracks, d.SilentTracks))]);
}

public static class DeleteAdminDeletedPlaylistEndpoint
{
    public static async Task<DeletedPlaylistInfo?> LoadAsync(long playlistId, IPlaylistSourceStore sources, CancellationToken ct) =>
        (await sources.ListDeletedAsync(ct)).FirstOrDefault(d => d.PlaylistId == playlistId);

    public static ProblemDetails Validate(DeletedPlaylistInfo? deleted) => deleted is not null ? WolverineContinue.NoProblems : PlaylistsProblems.DeletedPlaylistNotFound();

    /// <summary>
    /// <c>DELETE /api/admin/playlists/deleted/{playlistId}</c> : efface pour de bon une playlist supprimée par son créateur (sa ligne et son journal des vérifications ; rien ne reste). 204 ; 404
    /// <c>playlists.deleted_playlist_not_found</c> (déjà effacée, ou un défi s'en sert de nouveau).
    /// </summary>
    [WolverineDelete("/api/admin/playlists/deleted/{playlistId}", OperationId = "deleteAdminDeletedPlaylist")]
    [EmptyResponse]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public static async Task Delete(long playlistId, [NotBody] DeletedPlaylistInfo? deleted, IPlaylistSourceStore sources, CancellationToken ct) =>
        await sources.DeleteDeletedAsync(playlistId, ct);
}
