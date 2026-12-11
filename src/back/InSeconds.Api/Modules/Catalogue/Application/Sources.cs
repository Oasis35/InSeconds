using System.Text.RegularExpressions;
using FluentValidation;
using InSeconds.Api.Infrastructure.Settings;
using InSeconds.Api.Modules.Catalogue.Domain;
using InSeconds.Deezer;
using InSeconds.YouTube;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using Wolverine;
using Wolverine.Attributes;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Catalogue.Application;

// L'écran « Sources » de l'admin : ce qui remplit le sas « À valider » tout seul. Les playlists Deezer suivies, la répartition du pool par années
// face à une cible (pour choisir des playlists qui comblent les trous), et le rythme (interrupteur, nombre de candidats par passage).

/// <summary>
/// La répartition du pool (morceaux actifs qui ont une année) par tranche d'années, face à la part visée. Les tranches sont fixes ; seules les cibles
/// se règlent (<see cref="SuggestionOptions.YearTargetPercents"/>).
/// </summary>
public static class PoolBalance
{
    /// <summary>Les bornes (incluses) de chaque tranche ; vide d'un côté : ouverte de ce côté.</summary>
    public static readonly IReadOnlyList<(int? From, int? To)> Bands = [(null, 2009), (2010, 2014), (2015, 2019), (2020, 2022), (2023, null)];

    public static readonly IReadOnlyList<int> DefaultTargets = [15, 25, 30, 20, 10];

    public static PoolBalanceResponse Build(IReadOnlyList<YearCount> years, IReadOnlyList<int> targets)
    {
        var counts = Bands.Select(b => years.Where(y => (b.From is null || y.Year >= b.From) && (b.To is null || y.Year <= b.To)).Sum(y => y.Count)).ToList();
        var total = counts.Sum();
        var bands = Bands.Select((b, i) => new PoolBand(
            b.From, b.To, counts[i], total == 0 ? 0 : (int)Math.Round(100.0 * counts[i] / total, MidpointRounding.AwayFromZero), targets[i])).ToList();
        return new PoolBalanceResponse(total, bands);
    }
}

/// <param name="From">Première année de la tranche ; vide : « jusqu'à <paramref name="To"/> ».</param>
/// <param name="To">Dernière année de la tranche ; vide : « depuis <paramref name="From"/> ».</param>
/// <param name="Percent">Part du pool dans cette tranche, en % arrondi.</param>
/// <param name="TargetPercent">Part visée, en %.</param>
public sealed record PoolBand(int? From, int? To, int Count, int Percent, int TargetPercent);

public sealed record PoolBalanceResponse(int Total, IReadOnlyList<PoolBand> Bands);

/// <param name="LastReadAt">Le dernier passage qui l'a lue avec succès ; vide : jamais lue.</param>
/// <param name="LastAdded">Morceaux que ce passage en a déposés dans le sas.</param>
public sealed record FollowedPlaylistItem(long PlaylistId, string Title, int TrackCount, DateTimeOffset? LastReadAt, int? LastAdded)
{
    public static FollowedPlaylistItem Of(FollowedPlaylist p) => new(p.DeezerPlaylistId, p.Title, p.TrackCount, p.LastReadAt, p.LastAdded);
}

/// <param name="Enabled">L'interrupteur des suggestions (<c>Catalogue:Suggestions:Enabled</c>).</param>
/// <param name="PerRun">Candidats déposés au plus à chaque passage.</param>
/// <param name="MaxPlaylists">Le plafond de playlists suivies.</param>
/// <param name="CandidatesWithoutFans">Les candidats du sas (lus, pas écartés) dont les fans de l'artiste ne sont pas connus : ce que « Relire les fans » remet à la lecture.</param>
/// <param name="Youtube">L'état de la recherche des clips YouTube des candidats (aucun appel à YouTube pour le lire).</param>
public sealed record SourcesResponse(
    bool Enabled, int PerRun, int MaxPlaylists, IReadOnlyList<FollowedPlaylistItem> Playlists, PoolBalanceResponse Pool, int CandidatesWithoutFans,
    YoutubeSourceStatus Youtube);

/// <param name="Configured">Une clé d'API est présente.</param>
/// <param name="Enabled">L'interrupteur général (<c>Catalogue:Youtube:Enabled</c>).</param>
/// <param name="FindClipsEnabled">L'interrupteur de la recherche automatique (<c>Catalogue:Youtube:FindClipsEnabled</c>) ; le bouton de Sources l'ignore.</param>
/// <param name="SearchesToday">Recherches faites depuis le minuit du Pacifique (en mémoire, remis à zéro au redémarrage).</param>
/// <param name="PendingCount">Candidats qui attendent leur clip.</param>
public sealed record YoutubeSourceStatus(bool Configured, bool Enabled, bool FindClipsEnabled, int SearchesToday, int PendingCount);

public static class GetSourcesEndpoint
{
    /// <summary><c>GET /api/admin/catalogue/sources</c> : tout l'écran « Sources » en une lecture.</summary>
    [WolverineGet("/api/admin/catalogue/sources", OperationId = "getSources")]
    public static async Task<SourcesResponse> Get(
        IFollowedPlaylistStore playlists, ICatalogueQueries queries, ICandidateStore candidates, IOptionsMonitor<SuggestionOptions> options,
        IOptionsMonitor<ClipSearchOptions> youtubeOptions, IVideoDetailsSource videoSource, SearchQuotaGate quota, CancellationToken ct)
    {
        var settings = options.CurrentValue;
        var followed = await playlists.ListAsync(ct);
        var pool = PoolBalance.Build(await queries.ListPoolYearCountsAsync(ct), settings.EffectiveYearTargets);
        var withoutFans = await queries.CountCandidatesWithoutFansAsync(ct);
        var youtube = youtubeOptions.CurrentValue;
        var status = new YoutubeSourceStatus(
            videoSource.IsConfigured, youtube.Enabled, youtube.FindClipsEnabled, quota.SearchesToday, await candidates.CountClipTargetsAsync(ct));
        return new SourcesResponse(
            settings.Enabled, settings.EffectivePerRun, FollowedPlaylist.MaxFollowed, [.. followed.Select(FollowedPlaylistItem.Of)], pool, withoutFans, status);
    }
}

/// <summary>
/// Reconnaît l'identifiant d'une playlist Deezer dans ce que l'admin colle : l'identifiant seul, ou un lien <c>deezer.com/…/playlist/123</c>. Un lien
/// court de partage (<c>link.deezer.com/s/…</c>) ne se lit pas ici : il se résout chez Deezer (<see cref="IShortLinkResolver"/>, par <c>PlaylistStates</c>).
/// </summary>
public static partial class PlaylistInput
{
    [GeneratedRegex(@"^(?:https?://)?(?:www\.)?deezer\.com/(?:[a-z]{2}(?:-[a-z]{2})?/)?playlist/(\d{1,18})(?:[/?#].*)?$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex LinkPattern();

    public static bool TryParse(string? input, out long playlistId)
    {
        playlistId = 0;
        var text = input?.Trim();
        if (string.IsNullOrEmpty(text) || text.Length > 300)
            return false;
        if (text.Length <= 18 && text.All(char.IsAsciiDigit))
            return long.TryParse(text, out playlistId) && playlistId > 0;
        return LinkPattern().Match(text) is { Success: true } m && long.TryParse(m.Groups[1].Value, out playlistId) && playlistId > 0;
    }

    /// <summary>L'identifiant de la playlist que désigne ce texte : lu tel quel, ou résolu chez Deezer pour un lien court de partage. Seul endroit qui décide de ces cas.</summary>
    public static async Task<PlaylistIdResolution> ResolveAsync(string? input, IShortLinkResolver shortLinks, CancellationToken ct)
    {
        if (ShortLinkResolver.TryParseShortLink(input, out _))
        {
            return await shortLinks.ResolvePlaylistAsync(input!, ct) switch
            {
                ShortLinkLookup.Found found => new PlaylistIdResolution(PlaylistIdOutcome.Resolved, found.PlaylistId),
                ShortLinkLookup.Unavailable => new PlaylistIdResolution(PlaylistIdOutcome.Unavailable),
                _ => new PlaylistIdResolution(PlaylistIdOutcome.NotAPlaylist),
            };
        }

        return TryParse(input, out var id)
            ? new PlaylistIdResolution(PlaylistIdOutcome.Resolved, id)
            : new PlaylistIdResolution(PlaylistIdOutcome.NotAPlaylist);
    }
}

/// <summary>Ce que donne la lecture d'un texte collé : l'identifiant de la playlist, ou la raison de s'arrêter là.</summary>
public enum PlaylistIdOutcome
{
    Resolved,

    /// <summary>Le texte n'est ni un identifiant, ni un lien de playlist (ou un lien court qui mène ailleurs) : réponse déterminée.</summary>
    NotAPlaylist,

    /// <summary>Le lien court n'a pu être résolu (panne, délai, refus de Deezer) : on ne conclut rien.</summary>
    Unavailable,
}

public readonly record struct PlaylistIdResolution(PlaylistIdOutcome Outcome, long PlaylistId = 0);

/// <param name="Input">Un lien de playlist Deezer (long, ou court de partage <c>link.deezer.com/s/…</c>) ou son identifiant.</param>
public sealed record PlaylistRequest(string Input);

/// <summary>Ce que Deezer dit de la playlist collée, avant de la suivre.</summary>
public sealed record CheckedPlaylist(long PlaylistId, string Title, int TrackCount, bool AlreadyFollowed);

/// <summary>Une playlist lue chez Deezer pour une vérification ou un ajout : sans réponse (<c>Lookup</c> vide), quand l'entrée n'est pas une playlist.</summary>
public sealed record PlaylistState(PlaylistInfoLookup? Lookup, bool AlreadyFollowed, int FollowedCount);

internal static class PlaylistStates
{
    public static async Task<PlaylistState> LoadAsync(
        PlaylistRequest request, ITrackListSource deezer, IShortLinkResolver shortLinks, IFollowedPlaylistStore store, CancellationToken ct)
    {
        var resolution = await PlaylistInput.ResolveAsync(request.Input, shortLinks, ct);
        switch (resolution.Outcome)
        {
            case PlaylistIdOutcome.Unavailable:
                return new PlaylistState(new PlaylistInfoLookup.Unavailable(), false, 0);
            case PlaylistIdOutcome.NotAPlaylist:
                return new PlaylistState(null, false, 0);
        }

        var id = resolution.PlaylistId;
        var lookup = await deezer.GetPlaylistInfoAsync(id, ct);
        return new PlaylistState(lookup, await store.IsFollowedAsync(id, ct), await store.CountAsync(ct));
    }

    public static ProblemDetails Check(PlaylistState state) => state.Lookup switch
    {
        null => CatalogueProblems.PlaylistInvalid(),
        PlaylistInfoLookup.NotFound => CatalogueProblems.PlaylistNotFound(),
        PlaylistInfoLookup.Unavailable => CatalogueProblems.DeezerUnavailable(),
        _ => WolverineContinue.NoProblems,
    };

    public static DeezerPlaylistInfo Info(PlaylistState state) => ((PlaylistInfoLookup.Found)state.Lookup!).Playlist;
}

public static class CheckPlaylistEndpoint
{
    public static Task<PlaylistState> LoadAsync(
        PlaylistRequest request, ITrackListSource deezer, IShortLinkResolver shortLinks, IFollowedPlaylistStore store, CancellationToken ct) =>
        PlaylistStates.LoadAsync(request, deezer, shortLinks, store, ct);

    public static ProblemDetails Validate(PlaylistState state) => PlaylistStates.Check(state);

    /// <summary>
    /// <c>POST /api/admin/catalogue/sources/playlists/check</c> <c>{ input }</c> : lit la playlist chez Deezer (titre, nombre de morceaux) sans la suivre.
    /// 400 <c>catalogue.playlist_invalid</c>, 422 <c>catalogue.playlist_not_found</c>, 503 <c>catalogue.deezer_unavailable</c>.
    /// </summary>
    [WolverinePost("/api/admin/catalogue/sources/playlists/check", OperationId = "checkPlaylist")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status503ServiceUnavailable)]
    public static CheckedPlaylist Post(PlaylistRequest request, PlaylistState state)
    {
        var info = PlaylistStates.Info(state);
        return new CheckedPlaylist(info.PlaylistId, info.Title, info.TrackCount, state.AlreadyFollowed);
    }
}

public static class FollowPlaylistEndpoint
{
    public static Task<PlaylistState> LoadAsync(
        PlaylistRequest request, ITrackListSource deezer, IShortLinkResolver shortLinks, IFollowedPlaylistStore store, CancellationToken ct) =>
        PlaylistStates.LoadAsync(request, deezer, shortLinks, store, ct);

    public static ProblemDetails Validate(PlaylistState state)
    {
        if (state.Lookup is not PlaylistInfoLookup.Found)
            return PlaylistStates.Check(state);
        if (state.AlreadyFollowed)
            return CatalogueProblems.PlaylistAlreadyFollowed();
        return state.FollowedCount >= FollowedPlaylist.MaxFollowed ? CatalogueProblems.TooManyPlaylists() : WolverineContinue.NoProblems;
    }

    /// <summary>
    /// <c>POST /api/admin/catalogue/sources/playlists</c> <c>{ input }</c> : suit la playlist (relue chez Deezer, le titre et la taille sont ceux de
    /// Deezer). Les mêmes erreurs que la vérification, plus 409 <c>catalogue.playlist_already_followed</c> et <c>catalogue.too_many_playlists</c>.
    /// </summary>
    [WolverinePost("/api/admin/catalogue/sources/playlists", OperationId = "followPlaylist")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status503ServiceUnavailable)]
    public static async Task<FollowedPlaylistItem> Post(PlaylistRequest request, PlaylistState state, IFollowedPlaylistStore store, TimeProvider time, CancellationToken ct)
    {
        var info = PlaylistStates.Info(state);
        var playlist = new FollowedPlaylist(info.PlaylistId, info.Title, info.TrackCount, time.GetUtcNow());
        await store.AddAsync(playlist, ct);
        return FollowedPlaylistItem.Of(playlist);
    }
}

public static class UnfollowPlaylistEndpoint
{
    /// <summary><c>DELETE /api/admin/catalogue/sources/playlists/{playlistId}</c> : ne suit plus cette playlist, 204. Les candidats déjà déposés restent dans le sas.</summary>
    [WolverineDelete("/api/admin/catalogue/sources/playlists/{playlistId}", OperationId = "unfollowPlaylist")]
    [EmptyResponse]
    public static Task Delete(long playlistId, IFollowedPlaylistStore store, CancellationToken ct) => store.RemoveAsync(playlistId, ct);
}

public sealed record UpdateSourcesSettings(bool Enabled, int PerRun);

public sealed class UpdateSourcesSettingsValidator : AbstractValidator<UpdateSourcesSettings>
{
    public const int MaxPerRun = 100;

    public UpdateSourcesSettingsValidator() => RuleFor(x => x.PerRun).InclusiveBetween(1, MaxPerRun);
}

public sealed record SourcesSettingsResponse(bool Enabled, int PerRun);

public static class UpdateSourcesSettingsEndpoint
{
    /// <summary>
    /// <c>PUT /api/admin/catalogue/sources/settings</c> <c>{ enabled, perRun }</c> : l'interrupteur des suggestions et le nombre de candidats par
    /// passage. Pris en compte tout de suite (réglages relus à chaud). **Non transactionnelle** : l'écriture recharge la source des réglages, qui doit
    /// voir la ligne déjà enregistrée.
    /// </summary>
    [NonTransactional]
    [WolverinePut("/api/admin/catalogue/sources/settings", OperationId = "updateSourcesSettings")]
    public static async Task<SourcesSettingsResponse> Put(UpdateSourcesSettings request, [NotBody] SettingsStore settings, CancellationToken ct)
    {
        await settings.SetAsync($"{SuggestionOptions.Section}:{nameof(SuggestionOptions.Enabled)}", request.Enabled, ct);
        await settings.SetAsync($"{SuggestionOptions.Section}:{nameof(SuggestionOptions.PerRun)}", request.PerRun, ct);
        return new SourcesSettingsResponse(request.Enabled, request.PerRun);
    }
}

/// <param name="Enabled">L'interrupteur général (<c>Catalogue:Youtube:Enabled</c>).</param>
/// <param name="FindClipsEnabled">L'interrupteur de la recherche automatique (<c>Catalogue:Youtube:FindClipsEnabled</c>).</param>
public sealed record UpdateYoutubeSettings(bool Enabled, bool FindClipsEnabled);

public sealed record YoutubeSettingsResponse(bool Enabled, bool FindClipsEnabled);

public static class UpdateYoutubeSettingsEndpoint
{
    /// <summary>
    /// <c>PUT /api/admin/catalogue/sources/youtube-settings</c> <c>{ enabled, findClipsEnabled }</c> : l'interrupteur général et celui de la recherche
    /// automatique des clips. Pris en compte tout de suite (réglages relus à chaud). **Non transactionnelle** : l'écriture recharge la source des
    /// réglages, qui doit voir la ligne déjà enregistrée. La clé d'API n'est jamais là : sans elle, la fonction reste cachée quoi que disent les interrupteurs.
    /// </summary>
    [NonTransactional]
    [WolverinePut("/api/admin/catalogue/sources/youtube-settings", OperationId = "updateYoutubeSettings")]
    public static async Task<YoutubeSettingsResponse> Put(UpdateYoutubeSettings request, [NotBody] SettingsStore settings, CancellationToken ct)
    {
        await settings.SetAsync($"{ClipSearchOptions.Section}:{nameof(ClipSearchOptions.Enabled)}", request.Enabled, ct);
        await settings.SetAsync($"{ClipSearchOptions.Section}:{nameof(ClipSearchOptions.FindClipsEnabled)}", request.FindClipsEnabled, ct);
        return new YoutubeSettingsResponse(request.Enabled, request.FindClipsEnabled);
    }
}

/// <param name="Started">Faux : l'interrupteur est fermé, rien n'a été lancé.</param>
public sealed record RunSuggestionsResponse(bool Started);

public static class RunSuggestionsEndpoint
{
    /// <summary>
    /// <c>POST /api/admin/catalogue/sources/run</c> : lance un passage tout de suite, en arrière-plan (le résultat se lit dans le sas, et dans
    /// <c>/jobs</c> pour les passages planifiés). Fermé par l'interrupteur : rien ne part.
    /// </summary>
    [WolverinePost("/api/admin/catalogue/sources/run", OperationId = "runSuggestions")]
    public static (RunSuggestionsResponse, OutgoingMessages) Post(IOptionsMonitor<SuggestionOptions> options)
    {
        var messages = new OutgoingMessages();
        var enabled = options.CurrentValue.Enabled;
        if (enabled)
            messages.Add(new SuggestNewTracks());
        return (new RunSuggestionsResponse(enabled), messages);
    }
}
