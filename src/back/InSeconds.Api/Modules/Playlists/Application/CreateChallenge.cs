using FluentValidation;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Gameplay.Contracts;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.Infrastructure.RateLimiting;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Playlists.Application;

/// <summary>Le corps de la création d'un défi : le lien (ou l'identifiant) d'une playlist Deezer publique, tel que le joueur l'a collé.</summary>
public sealed record CreatePlaylistChallenge(string Playlist);

/// <summary>Le défi créé : son code (le lien à partager) et le titre de la playlist. Rien qui identifie un morceau (piège 31).</summary>
public sealed record PlaylistChallengeResponse(string Code, string PlaylistTitle);

public sealed class CreatePlaylistChallengeValidator : AbstractValidator<CreatePlaylistChallenge>
{
    /// <summary>Un lien de partage Deezer tient dans quelques dizaines de caractères ; au-delà, ce n'est pas un lien.</summary>
    public const int MaxLength = 300;

    public CreatePlaylistChallengeValidator() => RuleFor(x => x.Playlist).Must(p => !string.IsNullOrWhiteSpace(p)).MaximumLength(MaxLength);
}

/// <summary>Ce que la création a trouvé : le droit du joueur, la place qui lui reste et la lecture de la playlist (sans objet quand le reste refuse déjà).</summary>
public sealed record ChallengeCreation(Guid PlayerId, bool Allowed, bool LimitReached, PlaylistReading? Reading);

public static class CreatePlaylistChallengeEndpoint
{
    public static async Task<ChallengeCreation> LoadAsync(
        CreatePlaylistChallenge request, ICurrentPlayer current, IPlayerPermissions permissions, IChallengeStore store, IPlaylistSource source,
        PlaylistsRules rules, CancellationToken ct)
    {
        var playerId = current.PlayerId!.Value;
        // Le droit testeur n'appartient qu'aux comptes : il couvre « créer exige un compte ». Relu en base (cache d'une minute), jamais dans le cookie.
        if (!await permissions.HasAsync(playerId, PlayerPermissionKeys.Tester, ct))
            return new ChallengeCreation(playerId, false, false, null);
        // Le quota de Deezer n'est touché qu'une fois le droit et la limite vérifiés. Le texte collé n'est jamais journalisé (piège 36).
        if (await store.CountByCreatorAsync(playerId, ct) >= rules.MaxChallengesPerPlayer)
            return new ChallengeCreation(playerId, true, true, null);
        var reading = await source.ReadAsync(request.Playlist, rules.MaxPlaylistTracksRead, ct);
        // Le verrou n'est pris qu'après la lecture chez Deezer (qui peut durer) : il ne tient la transaction que le temps du recomptage. Deux créations
        // simultanées (double clic) ne dépassent pas la limite de défis : la seconde recompte une fois la première validée.
        await store.LockCreatorAsync(playerId, ct);
        return await store.CountByCreatorAsync(playerId, ct) >= rules.MaxChallengesPerPlayer
            ? new ChallengeCreation(playerId, true, true, null)
            : new ChallengeCreation(playerId, true, false, reading);
    }

    public static ProblemDetails Validate(ChallengeCreation creation, PlaylistsRules rules) => creation switch
    {
        { Allowed: false } => PlaylistsProblems.NotAllowed(),
        { LimitReached: true } => PlaylistsProblems.LimitReached(),
        { Reading: PlaylistReading.NotAPlaylist } => PlaylistsProblems.InvalidPlaylist(),
        { Reading: PlaylistReading.NotFound } => PlaylistsProblems.PlaylistNotFound(),
        { Reading: PlaylistReading.Unavailable } => PlaylistsProblems.DeezerUnavailable(),
        { Reading: PlaylistReading.Found { Playlist.Tracks.Count: var playable } } when playable < rules.MinPlayableTracks =>
            PlaylistsProblems.NotEnoughTracks(rules.MinPlayableTracks),
        _ => WolverineContinue.NoProblems,
    };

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
    public static async Task<PlaylistChallengeResponse> Post(
        CreatePlaylistChallenge request, [NotBody] ChallengeCreation creation, IChallengeStore store, ISeededShuffle shuffle, PlaylistsRules rules,
        IReservedNames reservedNames, TimeProvider time, ILogger<Challenge> logger, CancellationToken ct)
    {
        var playlist = ((PlaylistReading.Found)creation.Reading!).Playlist;
        var seed = ChallengeDraw.NewSeed();
        var tracks = ChallengeDraw.Pick(playlist.Tracks, rules.TracksPerChallenge, seed, shuffle);
        // Le titre est un texte libre de Deezer, montré à qui a le lien : un titre qui se fait passer pour le jeu (« Admin », « InSeconds »…) est remplacé.
        var shown = playlist.Title.Length > Challenge.PlaylistTitleLength ? playlist.Title[..Challenge.PlaylistTitleLength] : playlist.Title;
        var title = reservedNames.IsReserved(shown) ? Challenge.GenericTitle : shown;
        // Le verrou tient jusqu'à la validation, qui ajoute le défi : une création simultanée voit ce code pris et en tire un autre.
        await store.LockCodeAllocationAsync(ct);
        var challenge = Challenge.Create(await NewCodeAsync(store, ct), creation.PlayerId, playlist.PlaylistId, title, seed, tracks, time.GetUtcNow());
        store.Add(challenge);
        PlaylistsLog.ChallengeCreated(logger, challenge.Id, creation.PlayerId);
        return new PlaylistChallengeResponse(challenge.Code, challenge.PlaylistTitle);
    }

    private const int CodeAttempts = 5;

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
