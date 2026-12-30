using FluentValidation;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Infrastructure.RateLimiting;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Playlists.Application;

/// <summary>Le corps de la préparation d'une playlist : le lien collé, comme pour la création.</summary>
public sealed record PreparePlaylist(string Playlist);

/// <summary>Où en est la recherche des versions jouables : <c>Left</c> titres restent à chercher (0 : la playlist est prête), <c>Unavailable</c> : Deezer a coupé la recherche, à rappeler plus tard.</summary>
public sealed record PreparePlaylistResponse(int Left, bool Unavailable);

public sealed class PreparePlaylistValidator : AbstractValidator<PreparePlaylist>
{
    public PreparePlaylistValidator() => RuleFor(x => x.Playlist).Must(p => !string.IsNullOrWhiteSpace(p)).MaximumLength(CreatePlaylistChallengeValidator.MaxLength);
}

/// <summary>Ce que la préparation a lu : le droit du joueur et la lecture de la playlist.</summary>
public sealed record PlaylistPreparation(bool Allowed, PlaylistReading? Reading);

public static class PreparePlaylistEndpoint
{
    public static async Task<PlaylistPreparation> LoadAsync(
        PreparePlaylist request, ICurrentPlayer current, PlaylistsAccess playlistsAccess, IPlaylistConversions conversions, IPlaylistSource source, PlaylistsRules rules,
        CancellationToken ct)
    {
        // Même accès que la création. Le texte collé n'est jamais journalisé (piège 36).
        if (!await playlistsAccess.AllowsAsync(current.PlayerId!.Value, ct))
            return new PlaylistPreparation(false, null);
        // Une playlist à convertir n'a rien à préparer ici : la lire la convertirait tout de suite, hors de la file (POST /api/playlists/imports).
        if (conversions.IsConvertible(request.Playlist))
            return new PlaylistPreparation(true, null);
        return new PlaylistPreparation(true, await source.ReadAsync(request.Playlist, rules.MaxPlaylistTracksRead, ct));
    }

    public static ProblemDetails Validate(PlaylistPreparation preparation) => preparation switch
    {
        { Allowed: false } => PlaylistsProblems.NotAllowed(),
        { Reading: PlaylistReading.NotAPlaylist } => PlaylistsProblems.InvalidPlaylist(),
        { Reading: PlaylistReading.NotFound } => PlaylistsProblems.PlaylistNotFound(),
        { Reading: PlaylistReading.Unavailable } => PlaylistsProblems.DeezerUnavailable(),
        { Reading: PlaylistReading.SourceUnavailable down } => PlaylistsProblems.SourceUnavailable(down.Service),
        _ => WolverineContinue.NoProblems,
    };

    /// <summary>
    /// <c>POST /api/playlists/prepare</c> : quand une playlist Deezer n'a pas assez de titres jouables pour créer un défi. Lit la playlist puis cherche **tout de suite**
    /// (par lots, l'écran rappelle) une version jouable pour chacun de ses titres muets. Ne crée rien. Une playlist Spotify, ou sans muet, rend 0.
    /// Mêmes refus que la création (403 <c>playlists.not_allowed</c>, 400, 404, 503) ; 429 au-delà du débit de lecture.
    /// </summary>
    [Authorize]
    [WolverinePost("/api/playlists/prepare", OperationId = "preparePlaylist")]
    [EnableRateLimiting(RateLimitPolicies.PlaylistsRead)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status503ServiceUnavailable)]
    public static async Task<PreparePlaylistResponse> Post(PreparePlaylist request, [NotBody] PlaylistPreparation preparation, ITrackSubstitutions substitutions, CancellationToken ct)
    {
        if (preparation.Reading is not PlaylistReading.Found { Playlist: { Origin: null, Pending: { Count: > 0 } pending } })
            return new PreparePlaylistResponse(0, false);
        var progress = await substitutions.ResolveNowAsync(pending, SubstitutionOrigin.DeezerPlaylist, ct);
        return new PreparePlaylistResponse(progress.Left, progress.Unavailable);
    }
}
