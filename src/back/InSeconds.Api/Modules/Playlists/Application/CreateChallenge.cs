using FluentValidation;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Gameplay.Contracts;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.Infrastructure.RateLimiting;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Wolverine;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Playlists.Application;

/// <summary>Le corps de la création d'un défi : le lien (ou l'identifiant) d'une playlist Deezer publique, tel que le joueur l'a collé.</summary>
public sealed record CreatePlaylistChallenge(string Playlist);

/// <summary>
/// Le défi créé, tel que son créateur le voit : son code (le lien à partager), le titre et l'image de la playlist, combien de morceaux jouables elle a, combien
/// le créateur en a déjà vus (ce défi compris) et si elle est petite (<c>Playlists:SmallPlaylistTracks</c>, en comptant les titres dont on cherche encore une version jouable). Rien qui identifie un morceau (piège 31).
/// </summary>
/// <param name="SourceTracks">Pour un défi bâti depuis un lien Spotify : combien de morceaux la lecture de Spotify a rendus (<see cref="PlayableTracks"/> est la part retrouvée chez Deezer avec un extrait) ; <c>null</c> pour une playlist Deezer.</param>
/// <param name="SourceCapped">Spotify a rendu son maximum (100) : la playlist en a sans doute davantage, que nous ne pouvons pas lire.</param>
/// <param name="TruncatedFrom">La playlist Deezer annonce plus de morceaux que la lecture n'en prend (<c>Playlists:MaxPlaylistTracksRead</c>) : ce qu'elle annonce ; <c>null</c> sinon. Le créateur est prévenu que seuls les premiers sont lus, et que ce n'est pas un bug.</param>
/// <param name="TruncatedAt">Avec <paramref name="TruncatedFrom"/> : le nombre de morceaux lus au plus (le plafond) ; <c>null</c> sinon.</param>
/// <param name="LostTracks">Pour un défi bâti depuis un lien Spotify : les morceaux que Deezer n'a pas retrouvés (ce que Spotify en dit : artiste et titre), moins ceux que le créateur a déjà retrouvés à la main ; <c>null</c> pour une playlist Deezer. Le créateur seul reçoit cette réponse.</param>
public sealed record PlaylistChallengeResponse(
    string Code, string PlaylistTitle, string? PlaylistCoverUrl, int PlayableTracks, int SeenTracks, bool SmallPlaylist, int? SourceTracks = null, bool SourceCapped = false,
    IReadOnlyList<LostTrackResponse>? LostTracks = null, int? TruncatedFrom = null, int? TruncatedAt = null);

/// <summary>Un morceau d'une playlist Spotify que Deezer n'a pas retrouvé, tel que Spotify le nomme.</summary>
public sealed record LostTrackResponse(string Artist, string Title);

public sealed class CreatePlaylistChallengeValidator : AbstractValidator<CreatePlaylistChallenge>
{
    /// <summary>Un lien de partage Deezer tient dans quelques dizaines de caractères ; au-delà, ce n'est pas un lien.</summary>
    public const int MaxLength = 300;

    public CreatePlaylistChallengeValidator() => RuleFor(x => x.Playlist).Must(p => !string.IsNullOrWhiteSpace(p)).MaximumLength(MaxLength);
}

/// <summary>
/// Ce que la création (ou le nouveau tirage) a trouvé : le droit du joueur, la place qui lui reste, la lecture de la playlist (sans objet quand le reste
/// refuse déjà) et ce que le joueur a déjà tiré sur elle. <paramref name="Missing"/> : le défi à retirer n'existe pas ou n'est pas à ce joueur.
/// <paramref name="HandMade"/> : la playlist est composée à la main (<see cref="Challenge.HandMade"/>). <paramref name="Refusal"/> : un refus propre à la lecture (morceau non jouable, Deezer muet).
/// </summary>
public sealed record ChallengeCreation(
    Guid PlayerId, bool Allowed, bool LimitReached, PlaylistReading? Reading, IReadOnlyDictionary<long, DateTimeOffset>? LastDrawn = null, bool Missing = false,
    bool HandMade = false, ProblemDetails? Refusal = null);

/// <summary>Le déroulé commun de la création d'un défi et du nouveau tirage (« Tirer 5 autres ») : mêmes droits, même limite, même lecture, même tirage.</summary>
public static class ChallengeCreationFlow
{
    private const int CodeAttempts = 5;

    public static Task<ChallengeCreation> LoadAsync(
        Guid playerId, string playlistInput, IPlayerPermissions permissions, IChallengeStore store, IPoolAdditionStore additions, IPlaylistSource source,
        ITrackSubstitutions substitutions, PlaylistsRules rules, CancellationToken ct, bool allowStale = false) =>
        LoadAsync(
            playerId, permissions, store, rules,
            async () => await WithAdditionsAsync(
                playerId,
                // Un nouveau tirage ne fait pas attendre Deezer : il tire dans la dernière liste connue, même périmée, que la vérification en file remet à jour à côté.
                allowStale ? await source.ReadCachedAsync(playlistInput, rules.MaxPlaylistTracksRead, ct) : await source.ReadAsync(playlistInput, rules.MaxPlaylistTracksRead, ct),
                additions, substitutions, ct),
            false, ct);

    /// <summary>Le nouveau tirage d'une playlist faite à la main : son pool est celui des ajouts du créateur, rien n'est lu chez Deezer.</summary>
    public static Task<ChallengeCreation> LoadHandMadeRedrawAsync(
        Challenge challenge, IPlayerPermissions permissions, IChallengeStore store, IPoolAdditionStore additions, ITrackSubstitutions substitutions, PlaylistsRules rules,
        CancellationToken ct) =>
        LoadAsync(
            challenge.CreatorId, permissions, store, rules,
            async () =>
            {
                // Un morceau muet n'est jamais tiré : seuls les jouables et les jamais vérifiés forment le pool, plus la version jouable de chaque muet quand il y en a une.
                var all = await additions.ListAsync(challenge.CreatorId, challenge.PlaylistId, ct);
                var replacements = await PoolSubstitutions.ReplacementsAsync(all, substitutions, SubstitutionOrigin.HandMade, ct);
                var tracks = all.Where(a => a.IsDrawable).Select(a => a.ToTrack()).Concat(replacements).DistinctBy(t => t.DeezerTrackId).ToList();
                return new PlaylistReading.Found(new PlaylistContent(challenge.PlaylistId, challenge.PlaylistTitle, tracks.Count, tracks));
            },
            true, ct);

    /// <summary>Le déroulé commun : <paramref name="read"/> rend la playlist (chez Deezer, ou composée à la main) une fois le droit et la limite vérifiés.</summary>
    public static async Task<ChallengeCreation> LoadAsync(
        Guid playerId, IPlayerPermissions permissions, IChallengeStore store, PlaylistsRules rules, Func<Task<PlaylistReading>> read, bool handMade,
        CancellationToken ct)
    {
        // Le droit testeur n'appartient qu'aux comptes : il couvre « créer exige un compte ». Relu en base (cache d'une minute), jamais dans le cookie.
        if (!await permissions.HasAsync(playerId, PlayerPermissionKeys.Tester, ct))
            return new ChallengeCreation(playerId, false, false, null);
        // Le quota de Deezer n'est touché qu'une fois le droit et la limite vérifiés. Le texte collé n'est jamais journalisé (piège 36).
        if (await store.CountByCreatorAsync(playerId, ct) >= rules.MaxChallengesPerPlayer)
            return new ChallengeCreation(playerId, true, true, null);
        var reading = await read();
        // Le verrou n'est pris qu'après la lecture chez Deezer (qui peut durer) : il ne tient la transaction que le temps du recomptage. Deux créations
        // simultanées (double clic) ne dépassent pas la limite de défis : la seconde recompte une fois la première validée.
        await store.LockCreatorAsync(playerId, ct);
        if (await store.CountByCreatorAsync(playerId, ct) >= rules.MaxChallengesPerPlayer)
            return new ChallengeCreation(playerId, true, true, null);
        var lastDrawn = reading is PlaylistReading.Found found ? await store.LastDrawnByCreatorAsync(playerId, found.Playlist.PlaylistId, ct) : null;
        return new ChallengeCreation(playerId, true, false, reading, lastDrawn, HandMade: handMade);
    }

    /// <summary>
    /// Une playlist Spotify : le pool compte aussi les morceaux que le créateur a retrouvés à la main (ils s'ajoutent à ceux de la conversion, sans doublon), et ces
    /// morceaux ne sont plus « perdus ». Une playlist Deezer, ou une lecture qui n'a pas abouti, reste telle quelle.
    /// </summary>
    private static async Task<PlaylistReading> WithAdditionsAsync(
        Guid playerId, PlaylistReading reading, IPoolAdditionStore additions, ITrackSubstitutions substitutions, CancellationToken ct)
    {
        if (reading is not PlaylistReading.Found { Playlist: { Origin: not null } playlist })
            return reading;
        // Les morceaux retrouvés à la main que Deezer a dit muets ne sont pas tirés (ils restent retrouvés : jamais de retour dans les perdus).
        var all = await additions.ListAsync(playerId, playlist.PlaylistId, ct);
        var added = all.Where(a => a.IsDrawable).ToList();
        if (all.Count == 0)
            return reading;
        var keys = all.Select(a => a.SourceKey).ToHashSet();
        var replacements = await PoolSubstitutions.ReplacementsAsync(all, substitutions, SubstitutionOrigin.SpotifyPlaylist, ct);
        return new PlaylistReading.Found(playlist with
        {
            Tracks = [.. playlist.Tracks.Concat(added.Select(a => a.ToTrack())).Concat(replacements).DistinctBy(t => t.DeezerTrackId)],
            LostTracks = playlist.LostTracks?.Where(l => !keys.Contains(PoolAddition.KeyOf(l.Artist, l.Title))).ToList(),
        });
    }

    public static ProblemDetails Check(ChallengeCreation creation, PlaylistsRules rules) => creation switch
    {
        { Allowed: false } => PlaylistsProblems.NotAllowed(),
        { Missing: true } => PlaylistsProblems.ChallengeNotFound(),
        { LimitReached: true } => PlaylistsProblems.LimitReached(),
        { Refusal: { } refusal } => refusal,
        { Reading: PlaylistReading.NotAPlaylist } => PlaylistsProblems.InvalidPlaylist(),
        { Reading: PlaylistReading.NotFound } => PlaylistsProblems.PlaylistNotFound(),
        { Reading: PlaylistReading.Unavailable } => PlaylistsProblems.DeezerUnavailable(),
        { Reading: PlaylistReading.SpotifyUnavailable } => PlaylistsProblems.SpotifyUnavailable(),
        { Reading: PlaylistReading.Found { Playlist.Tracks.Count: var playable } } when playable < rules.MinPlayableTracks =>
            PlaylistsProblems.NotEnoughTracks(rules.MinPlayableTracks),
        _ => WolverineContinue.NoProblems,
    };

    /// <summary>Tire les morceaux (les jamais tirés par ce créateur d'abord, puis les moins récents), ajoute le défi et rend ce que son créateur voit.</summary>
    public static async Task<PlaylistChallengeResponse> CreateAsync(
        ChallengeCreation creation, IChallengeStore store, ISeededShuffle shuffle, PlaylistsRules rules, IReservedNames reservedNames, TimeProvider time,
        ILogger<Challenge> logger, CancellationToken ct, IPlaylistSourceStore? sources = null)
    {
        var playlist = ((PlaylistReading.Found)creation.Reading!).Playlist;
        var lastDrawn = creation.LastDrawn ?? new Dictionary<long, DateTimeOffset>();
        var seed = ChallengeDraw.NewSeed();
        // Une playlist Deezer plus longue que le plafond de lecture n'est lue que jusqu'à lui : on le dit, pour que ce ne passe pas pour un bug.
        var truncated = !creation.HandMade && playlist.Origin is null && playlist.AnnouncedTrackCount > rules.MaxPlaylistTracksRead;
        var tracks = ChallengeDraw.Pick(playlist.Tracks, rules.TracksPerChallenge, seed, shuffle, lastDrawn);
        // Le titre est un texte libre de Deezer, montré à qui a le lien : un titre qui se fait passer pour le jeu (« Admin », « InSeconds »…) est remplacé.
        var shown = playlist.Title.Length > Challenge.PlaylistTitleLength ? playlist.Title[..Challenge.PlaylistTitleLength] : playlist.Title;
        var title = reservedNames.IsReserved(shown) ? Challenge.GenericTitle : shown;
        // Le verrou tient jusqu'à la validation, qui ajoute le défi : une création simultanée voit ce code pris et en tire un autre.
        await store.LockCodeAllocationAsync(ct);
        var challenge = Challenge.Create(
            await NewCodeAsync(store, ct), creation.PlayerId, playlist.PlaylistId, title, playlist.CoverUrl, seed, tracks, time.GetUtcNow(), playlist.Origin?.Reference, creation.HandMade,
            playableTracks: playlist.Tracks.Count, announcedTracks: creation.HandMade ? null : playlist.AnnouncedTrackCount);
        store.Add(challenge);
        // La playlist vient d'être lue chez Deezer : sa taille et la date nourrissent la liste « Tes playlists » (jamais pour une faite à la main).
        if (sources is not null && !creation.HandMade)
            await sources.RecordReadAsync(
                playlist.PlaylistId, playlist.AnnouncedTrackCount, playlist.Checksum, playlist.Silent is null && playlist.LostTracks is null ? null : playlist.Tracks.Count,
                playlist.Silent?.Count ?? playlist.LostTracks?.Count, time.GetUtcNow(), time.GetUtcNow() + (playlist.Origin is null ? rules.RefreshAfter : rules.SpotifyRefreshMinInterval), ct);
        PlaylistsLog.ChallengeCreated(logger, challenge.Id, creation.PlayerId);
        return new PlaylistChallengeResponse(
            challenge.Code, challenge.PlaylistTitle, challenge.PlaylistCoverUrl, playlist.Tracks.Count, ChallengeDraw.CountSeen(playlist.Tracks, lastDrawn, tracks),
            // Petite : à juger avec les titres sans extrait dont on cherche encore une version jouable, sinon une playlist jamais lue (on n'attend pas la recherche) le serait à tort.
            playlist.Tracks.Count + (playlist.Pending?.Count ?? 0) < rules.SmallPlaylistTracks && !creation.HandMade, playlist.SourceTracks, playlist.SourceTracks >= PlaylistContent.ConversionTrackLimit,
            playlist.LostTracks?.Select(l => new LostTrackResponse(l.Artist, l.Title)).ToList(),
            truncated ? playlist.AnnouncedTrackCount : null, truncated ? rules.MaxPlaylistTracksRead : null);
    }

    /// <summary>Un code qu'aucun défi n'a (le verrou de l'attribution écarte l'égalité simultanée ; l'index unique reste le dernier filet).</summary>
    private static async Task<string> NewCodeAsync(IChallengeStore store, CancellationToken ct)
    {
        for (var attempt = 0; attempt < CodeAttempts; attempt++)
        {
            var code = ChallengeCode.Generate();
            if (!await store.CodeExistsAsync(code, ct))
                return code;
        }

        throw new InvalidOperationException("Aucun code de défi libre après plusieurs tirages.");
    }
}

public static class CreatePlaylistChallengeEndpoint
{
    public static Task<ChallengeCreation> LoadAsync(
        CreatePlaylistChallenge request, ICurrentPlayer current, IPlayerPermissions permissions, IChallengeStore store, IPoolAdditionStore additions,
        IPlaylistSource source, ITrackSubstitutions substitutions, PlaylistsRules rules, CancellationToken ct) =>
        ChallengeCreationFlow.LoadAsync(current.PlayerId!.Value, request.Playlist, permissions, store, additions, source, substitutions, rules, ct);

    public static ProblemDetails Validate(ChallengeCreation creation, PlaylistsRules rules) => ChallengeCreationFlow.Check(creation, rules);

    /// <summary>
    /// <c>POST /api/playlists</c> : crée un défi sur une playlist Deezer publique (cinq morceaux tirés au hasard et figés) et rend son code. 403
    /// <c>playlists.not_allowed</c> sans le droit testeur (un invité n'en a pas), 400 <c>playlists.invalid_playlist</c>, 404
    /// <c>playlists.playlist_not_found</c> (inexistante ou privée), 409 <c>playlists.not_enough_tracks</c> ou <c>playlists.limit_reached</c>, 503
    /// <c>playlists.deezer_unavailable</c>, 429 au-delà de 10 créations en 10 minutes.
    /// </summary>
    [Authorize]
    [WolverinePost("/api/playlists", OperationId = "createPlaylistChallenge")]
    [EnableRateLimiting(RateLimitPolicies.PlaylistsWrite)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status503ServiceUnavailable)]
    public static Task<PlaylistChallengeResponse> Post(
        CreatePlaylistChallenge request, [NotBody] ChallengeCreation creation, IChallengeStore store, ISeededShuffle shuffle, PlaylistsRules rules,
        IReservedNames reservedNames, TimeProvider time, ILogger<Challenge> logger, IPlaylistSourceStore sources, CancellationToken ct) =>
        ChallengeCreationFlow.CreateAsync(creation, store, shuffle, rules, reservedNames, time, logger, ct, sources);
}

public static class RedrawPlaylistChallengeEndpoint
{
    /// <summary>Le défi doit être à ce joueur : un autre code, ou le code d'un autre, répond pareil (404), sans dire qu'il existe.</summary>
    public static async Task<ChallengeCreation> LoadAsync(
        string code, ICurrentPlayer current, IPlayerPermissions permissions, IChallengeStore store, IPoolAdditionStore additions, IPlaylistSource source,
        ITrackSubstitutions substitutions, PlaylistsRules rules, CancellationToken ct)
    {
        var playerId = current.PlayerId!.Value;
        var challenge = ChallengeCode.Normalize(code) is { } normalized ? await store.FindByCodeAsync(normalized, ct) : null;
        if (challenge is { HandMade: true } && challenge.CreatorId == playerId)
            return await ChallengeCreationFlow.LoadHandMadeRedrawAsync(challenge, permissions, store, additions, substitutions, rules, ct);
        if (challenge is null || challenge.CreatorId != playerId)
            return new ChallengeCreation(playerId, true, false, null, Missing: true);

        // Le ▶ n'attend jamais Deezer pour la fraîcheur : il tire dans la dernière liste connue (le cache, même périmé). La vérification en file qui la remet à jour
        // à côté se met en file dans Post, une fois le tirage accepté : un refus ne réserve rien. Les battements de l'écran la gardent à jour avant le clic.
        return await ChallengeCreationFlow.LoadAsync(
            playerId, challenge.SourceInput, permissions, store, additions, source, substitutions, rules, ct, allowStale: true);
    }

    public static ProblemDetails Validate(ChallengeCreation creation, PlaylistsRules rules) => ChallengeCreationFlow.Check(creation, rules);

    /// <summary>
    /// <c>POST /api/playlists/{code}/redraw</c> : « Tirer 5 autres » : un nouveau défi (un nouveau lien) sur la même playlist, réservé à son créateur. Il
    /// préfère les morceaux que ce créateur n'a jamais tirés sur cette playlist, puis les moins récemment tirés ; quand tout a été vu, il reboucle sans le
    /// dire. Il compte dans la limite de défis. Mêmes refus que la création, plus 404 <c>playlists.challenge_not_found</c> (défi inconnu ou d'un autre).
    /// </summary>
    [Authorize]
    [WolverinePost("/api/playlists/{code}/redraw", OperationId = "redrawPlaylistChallenge")]
    [EnableRateLimiting(RateLimitPolicies.PlaylistsWrite)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status503ServiceUnavailable)]
    public static async Task<PlaylistChallengeResponse> Post(
        [NotBody] ChallengeCreation creation, IChallengeStore store, ISeededShuffle shuffle, PlaylistsRules rules, IReservedNames reservedNames,
        TimeProvider time, ILogger<Challenge> logger, IPlaylistSourceStore sources, PlaylistRefreshBacklog backlog, IMessageBus bus, CancellationToken ct)
    {
        var response = await ChallengeCreationFlow.CreateAsync(creation, store, shuffle, rules, reservedNames, time, logger, ct, sources);
        // Le tirage est accepté : la vérification de la playlist (une seule, si la dernière date de plus de RefreshAfter) part à côté, et réchauffe son cache.
        if (!creation.HandMade && ((PlaylistReading.Found)creation.Reading!).Playlist is { } playlist)
        {
            foreach (var id in await PlaylistRefreshClaims.ClaimAsync([playlist.PlaylistId], 1, sources, rules, backlog, time, ct))
                await bus.PublishAsync(new RefreshPlaylistSource(id, Warm: playlist.Origin is null, OriginReference: playlist.Origin?.Reference));
        }

        return response;
    }
}
