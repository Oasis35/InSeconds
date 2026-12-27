using FluentValidation;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.Infrastructure.RateLimiting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Playlists.Application;

/// <summary>
/// Lire un défi sur playlist : ouvert à qui a le lien, sans cookie ni joueur (titre, paliers, extraits). Rien n'est écrit ici ; la partie d'un joueur
/// (plancher d'écoute, seconde tentative, indices) vit dans <c>PlaySessions</c>, qui exige un joueur (un invité a son cookie).
/// </summary>
public static class PlayChallenge
{
    /// <summary>Le refus commun des trois routes de jeu : un code inconnu, mal écrit ou supprimé, sans distinction.</summary>
    public static ProblemDetails NotFound() => PlaylistsProblems.ChallengeNotFound();
}

/// <summary>Ce que la page de jeu apprend du défi : son titre, l'image de la playlist (petite, montrée à qui a le lien), le nombre de morceaux et les règles de la manche (paliers d'écoute et points, seconde tentative, indices : celles du défi du jour).</summary>
public sealed record PlaylistChallengeView(
    string Code, string PlaylistTitle, string? PlaylistCoverUrl, int TrackCount, IReadOnlyList<decimal> AllowedDurationsSeconds, IReadOnlyList<PlaylistDurationScore> DurationScores,
    int RetryScorePercent, int HintsPerChallenge, IReadOnlyList<decimal> HintUnlockSeconds, int? CreatorScore = null, string? CreatorPseudo = null, GroupChallengeView? GroupChallenge = null);

public sealed record PlaylistDurationScore(decimal Seconds, int Score);

public static class GetPlaylistChallengeEndpoint
{
    public static Task<Challenge?> LoadAsync(string code, IChallengeStore store, CancellationToken ct) =>
        ChallengeCode.Normalize(code) is { } normalized ? store.FindByCodeAsync(normalized, ct) : Task.FromResult<Challenge?>(null);

    public static ProblemDetails Validate(Challenge? challenge) => challenge is null ? PlayChallenge.NotFound() : WolverineContinue.NoProblems;

    /// <summary>
    /// <c>GET /api/playlists/{code}</c> : le défi de ce lien (titre de la playlist, nombre de morceaux, barème, et le score du créateur sur son lien s'il l'a
    /// terminé : un nombre seul, à battre) et le pseudo du compte du créateur (« Défi lancé par Léa » : toujours son pseudo, jamais « Un ami » ; vide si son compte a été supprimé). Sans cookie, le lien
    /// est le même pour tous ; avec un cookie, un **membre** d'un groupe à qui le défi est proposé reçoit en plus <c>groupChallenge</c> (le groupe, combien ont
    /// joué, et le classement avec les pseudos une fois sa partie terminée), jamais un autre joueur. 404
    /// <c>playlists.challenge_not_found</c> pour un code inconnu, mal écrit ou d'un défi supprimé, sans distinction.
    /// </summary>
    [WolverineGet("/api/playlists/{code}", OperationId = "getPlaylistChallenge")]
    [EnableRateLimiting(RateLimitPolicies.PlaylistsPlay)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    public static async Task<PlaylistChallengeView> Get([NotBody] Challenge challenge, PlaylistsRules rules, IPlaylistPlayQueries queries, IPlayerDirectory players, ICurrentPlayer current, GroupChallengeViewer groups, IPlaylistTitleMasks masks, CancellationToken ct)
    {
        var shown = ShownPlaylist.Of(challenge.PlaylistTitle, challenge.PlaylistCoverUrl, (await masks.AmongAsync([challenge.PlaylistId], ct)).Count > 0);
        return new(
            challenge.Code, shown.Title, shown.CoverUrl, challenge.Tracks.Count, rules.AllowedDurations,
            [.. rules.DurationScores.Select(s => new PlaylistDurationScore(s.Seconds, s.Score))], rules.RetryScorePercent, rules.HintsPerChallenge, rules.HintUnlockSeconds,
            await queries.CreatorScoreAsync(challenge.Id, challenge.CreatorId, ct),
            (await players.GetPseudosAsync([challenge.CreatorId], ct)).GetValueOrDefault(challenge.CreatorId),
            await groups.ForAsync(challenge, current.PlayerId, ct));
    }
}

/// <param name="Position">Le rang du morceau dans le défi, de 1 à son nombre de morceaux.</param>
/// <param name="PreviewUrl">L'extrait de 30 s, signé et périssable (piège 14) ; vide si Deezer n'en a pas : le joueur passe le morceau.</param>
public sealed record PlaylistTrackSlot(int Position, string PreviewUrl);

public sealed record PlaylistPreviewsResponse(IReadOnlyList<PlaylistTrackSlot> Tracks);

/// <summary>Le défi et ce que Deezer a répondu pour ses extraits (nul si le défi n'existe pas : rien n'est demandé à Deezer).</summary>
public sealed record PreviewsLoad(Challenge? Challenge, PlaylistPreviews? Previews);

public static class GetPlaylistPreviewsEndpoint
{
    public static async Task<PreviewsLoad> LoadAsync(
        string code, IChallengeStore store, IPlaylistSource source, IPoolAdditionStore pool, ITrackSubstitutions substitutions, TimeProvider time, CancellationToken ct)
    {
        var challenge = await GetPlaylistChallengeEndpoint.LoadAsync(code, store, ct);
        if (challenge is null)
            return new PreviewsLoad(null, null);
        // Les décisions de l'admin sur les remplacements d'abord : les extraits se demandent pour les morceaux d'aujourd'hui.
        await ChallengeRealignment.RealignAsync(challenge, store, substitutions, ct);
        var previews = await source.GetPreviewUrlsAsync([.. challenge.Tracks.Select(t => t.DeezerTrackId)], ct);
        await SilentPreviews.NoteAsync(challenge, previews, pool, store, substitutions, time, ct);
        return new PreviewsLoad(challenge, previews);
    }

    /// <summary>Un morceau sur lequel Deezer n'a pas répondu n'est pas « sans extrait » (piège 16) : 503, le front redemande, le joueur ne passe rien.</summary>
    public static ProblemDetails Validate(PreviewsLoad load) => load switch
    {
        { Challenge: null } => PlayChallenge.NotFound(),
        { Previews.Unavailable.Count: > 0 } => PlaylistsProblems.DeezerUnavailable(),
        _ => WolverineContinue.NoProblems,
    };

    /// <summary>
    /// <c>GET /api/playlists/{code}/previews</c> : l'adresse fraîche de l'extrait de chaque morceau, **par rang** (ni artiste, ni titre, ni identifiant
    /// Deezer). Rien n'est gardé : l'adresse est signée et expire au bout de 15 min, le front en redemande une au premier échec de lecture (piège 14).
    /// Un morceau sans extrait a une adresse vide.
    /// </summary>
    [WolverineGet("/api/playlists/{code}/previews", OperationId = "getPlaylistPreviews")]
    [EnableRateLimiting(RateLimitPolicies.PlaylistsPreview)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status503ServiceUnavailable)]
    public static PlaylistPreviewsResponse Get([NotBody] PreviewsLoad load) =>
        new([.. load.Challenge!.Tracks.OrderBy(t => t.Position).Select(t => new PlaylistTrackSlot(t.Position, load.Previews!.Urls.GetValueOrDefault(t.DeezerTrackId, string.Empty)))]);
}

/// <summary>Un muet vu au jeu : Deezer a répondu « sans extrait » pour un morceau du défi, on le note dans le pool pour qu'il ne soit plus tiré.</summary>
public static class SilentPreviews
{
    /// <summary>
    /// Marque muets, dans le pool du créateur (playlist faite à la main, ou morceaux retrouvés d'une playlist Spotify), les morceaux du défi que Deezer dit sans extrait. Un morceau sur
    /// lequel Deezer n'a pas répondu n'est jamais marqué (piège 16). Sans effet pour une playlist Deezer pure, qui n'a pas de pool stocké.
    /// </summary>
    public static async Task NoteAsync(
        Challenge challenge, PlaylistPreviews previews, IPoolAdditionStore pool, IChallengeStore challenges, ITrackSubstitutions substitutions, TimeProvider time, CancellationToken ct)
    {
        // Une réponse incomplète fait refuser la requête (503) et la transaction de l'endpoint avec elle (cette écriture y participe) : rien n'est noté, la prochaine ouverture le fera.
        if (previews.Unavailable.Count > 0)
            return;
        var ids = challenge.Tracks.Select(t => t.DeezerTrackId).ToList();
        var silent = ids.Where(id => !previews.Urls.ContainsKey(id)).ToList();
        var playable = ids.Where(previews.Urls.ContainsKey).ToList();
        var now = time.GetUtcNow();
        // Un titre muet qui a désormais une version jouable est échangé dans ce défi (jamais pendant une partie en cours) : le défi envoyé se répare, ses prochains joueurs l'entendent.
        if (silent.Count > 0)
        {
            var applied = await substitutions.ApplyAsync(silent, ct);
            // Seuls les titres réellement échangés sortent des muets : les autres (partie en cours, remplaçant déjà dans le défi) restent notés et marqués. La réponse de cet appel
            // porte encore l'ancien identifiant (emplacement vide pour ce titre, une seule fois) : une partie en cours ne change jamais de morceau, les suivants entendent le remplaçant.
            var swapped = applied.Count > 0 ? await challenges.SubstituteTracksAsync(challenge.Id, [.. applied.Values], ct) : new HashSet<long>();
            if (swapped.Count > 0)
                silent = [.. silent.Where(id => !swapped.Contains(id))];
        }

        // Le défi lui-même porte la date, pour toute source : c'est ce qui permet de prévenir le créateur d'un titre muet dans un défi envoyé.
        await challenges.NoteSilentTracksAsync(challenge.CreatorId, challenge.PlaylistId, silent, playable, now, ct);
        if (silent.Count > 0 && (challenge.HandMade || challenge.OriginReference is not null))
            await pool.MarkSilentAsync(challenge.CreatorId, challenge.PlaylistId, silent, now, ct);
        // Un titre vu muet au jeu : on lui cherche une version jouable en arrière-plan (la partie en cours ne change jamais de morceau, le prochain tirage en profite).
        await PoolSubstitutions.QueueAsync(
            challenge.Tracks.Where(t => silent.Contains(t.DeezerTrackId)).Select(t => new SubstitutionRequest(t.DeezerTrackId, t.Artist, t.Title)),
            PoolSubstitutions.OriginOf(challenge), substitutions, ct);
    }
}
