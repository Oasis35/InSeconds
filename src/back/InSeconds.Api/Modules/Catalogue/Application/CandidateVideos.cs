using FluentValidation;
using InSeconds.Api.Modules.Catalogue.Domain;
using InSeconds.YouTube;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using Wolverine;
using Wolverine.Attributes;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Catalogue.Application;

// Les routes admin des clips YouTube : la liste des détails (lue par le cache, une seule requête pour tout le sas), l'aperçu d'une adresse collée, la pose
// et le retrait d'un clip, et le bouton « Chercher les clips ». « Configuré » veut dire clé présente ET interrupteur général ouvert. Jamais d'identifiant de
// vidéo, de titre ni de chaîne dans un journal (pièges 36 et 56) : ces routes n'en écrivent aucun.

/// <summary>Les détails d'un clip noté, tels que YouTube les a donnés ; <paramref name="Stale"/> : valeur plus vieille que 24 h, servie parce que YouTube ne répond pas.</summary>
public sealed record CandidateVideoDetail(
    int CandidateId, string VideoId, string Title, string Channel, long? Views, int? DurationSeconds, DateTimeOffset? PublishedAt, bool Embeddable,
    DateTimeOffset ReadAt, bool Stale);

/// <summary>Les détails d'une vidéo lus pour un aperçu : rien n'est enregistré, donc ni candidat ni état de fraîcheur.</summary>
public sealed record VideoPreview(
    string VideoId, string Title, string Channel, long? Views, int? DurationSeconds, DateTimeOffset? PublishedAt, bool Embeddable, DateTimeOffset ReadAt);

/// <param name="Configured">Faux : clé absente ou interrupteur général fermé, aucun appel n'a été fait et la liste est vide.</param>
/// <param name="Unavailable">Vrai : YouTube n'a pas pu répondre pour au moins un clip sans valeur gardée (une vidéo absente n'est alors pas forcément disparue).</param>
/// <param name="Items">Un élément par clip dont les détails sont connus ; une vidéo disparue chez YouTube est simplement absente.</param>
public sealed record CandidateVideosResponse(bool Configured, bool Unavailable, IReadOnlyList<CandidateVideoDetail> Items);

/// <summary>Une adresse de vidéo YouTube, ou son identifiant seul.</summary>
public sealed record VideoLink(string Value);

/// <param name="Count">Les candidats mis en file pour la recherche (au plus <c>MaxSearchesPerRun</c>) ; zéro : rien à chercher.</param>
public sealed record FindClipsResponse(int Count);

public sealed class VideoLinkValidator : AbstractValidator<VideoLink>
{
    // La forme seulement : une valeur vide ou absurde est refusée plus loin avec son code (catalogue.youtube_invalid_link).
    public VideoLinkValidator() => RuleFor(x => x.Value).MaximumLength(2000);
}

internal static class YoutubeAccess
{
    public static bool IsConfigured(IOptionsMonitor<ClipSearchOptions> options, IVideoDetailsSource source) => options.CurrentValue.Enabled && source.IsConfigured;

    /// <summary>La vidéo lue et fraîche, ou le problème à rendre. Une valeur périmée (panne en cours) ne prouve pas que la vidéo existe encore.</summary>
    public static ProblemDetails? Problem(string videoId, VideoReadResult read)
    {
        if (read.Videos.TryGetValue(videoId, out var video) && !video.Stale)
            return null;
        if (read.QuotaExceeded)
            return CatalogueProblems.YoutubeQuotaExceeded();
        if (read.Unavailable)
            return CatalogueProblems.YoutubeUnavailable();
        return CatalogueProblems.YoutubeVideoNotFound();
    }
}

/// <summary>Ce que la liste a lu : la configuration, et les clips notés avec ce que le cache en sait.</summary>
public sealed record CandidateVideosLookup(bool Configured, IReadOnlyList<ClipCheck> Clips, VideoReadResult? Read);

public static class ListCandidateVideosEndpoint
{
    public static async Task<CandidateVideosLookup> LoadAsync(
        ICandidateStore candidates, VideoDetailsCache cache, IVideoDetailsSource source, IOptionsMonitor<ClipSearchOptions> options, CancellationToken ct)
    {
        if (!YoutubeAccess.IsConfigured(options, source))
            return new CandidateVideosLookup(false, [], null);
        var clips = await candidates.ListCandidateClipsAsync(ct);
        if (clips.Count == 0)
            return new CandidateVideosLookup(true, clips, null);
        return new CandidateVideosLookup(true, clips, await cache.GetAsync(clips.Select(c => c.VideoId).Distinct().ToList(), ct));
    }

    /// <summary>
    /// <c>GET /api/admin/catalogue/candidates/videos</c> : durée, vues et disponibilité des clips notés, **un seul appel groupé** chez YouTube (le cache
    /// de 24 h absorbe les relectures ; en panne, une valeur de moins de 7 jours est servie marquée <c>stale</c>). Non configuré : 200, <c>configured</c>
    /// faux, liste vide, aucun appel. Une vidéo disparue est absente de la liste.
    /// </summary>
    [WolverineGet("/api/admin/catalogue/candidates/videos", OperationId = "listCandidateVideos")]
    public static CandidateVideosResponse Get([NotBody] CandidateVideosLookup lookup)
    {
        if (!lookup.Configured || lookup.Read is not { } read)
            return new CandidateVideosResponse(lookup.Configured, false, []);

        var items = new List<CandidateVideoDetail>();
        var missing = false;
        foreach (var clip in lookup.Clips)
        {
            if (read.Videos.TryGetValue(clip.VideoId, out var video))
                items.Add(Detail(clip.CandidateId, video));
            else
                missing = true;
        }

        // « Indisponible » seulement si une réponse manque faute de lecture : sinon l'absence est une vraie disparition.
        return new CandidateVideosResponse(true, missing && (read.QuotaExceeded || read.Unavailable), items);
    }

    internal static CandidateVideoDetail Detail(int candidateId, CachedVideo video) => new(
        candidateId, video.Details.VideoId, video.Details.Title, video.Details.Channel, video.Details.Views, video.Details.DurationSeconds,
        video.Details.PublishedAt, video.Details.Embeddable, video.ReadAt, video.Stale);
}

/// <summary>Ce que l'aperçu a chargé : la configuration, l'identifiant lu dans la valeur collée, et la lecture de la vidéo.</summary>
public sealed record VideoPreviewLookup(bool Configured, string? VideoId, VideoReadResult? Read);

public static class PreviewVideoEndpoint
{
    public static async Task<VideoPreviewLookup> LoadAsync(
        VideoLink request, VideoDetailsCache cache, IVideoDetailsSource source, IOptionsMonitor<ClipSearchOptions> options, CancellationToken ct)
    {
        if (!YoutubeAccess.IsConfigured(options, source))
            return new VideoPreviewLookup(false, null, null);
        if (!YouTubeLinks.TryParseVideoId(request.Value, out var videoId))
            return new VideoPreviewLookup(true, null, null);
        return new VideoPreviewLookup(true, videoId, await cache.GetAsync([videoId], ct));
    }

    public static ProblemDetails Validate(VideoPreviewLookup lookup) => lookup switch
    {
        { Configured: false } => CatalogueProblems.YoutubeNotConfigured(),
        { VideoId: null } => CatalogueProblems.YoutubeInvalidLink(),
        _ => YoutubeAccess.Problem(lookup.VideoId!, lookup.Read!) ?? WolverineContinue.NoProblems,
    };

    /// <summary>
    /// <c>POST /api/admin/catalogue/youtube/preview</c> <c>{ value }</c> : les détails d'une adresse YouTube ou d'un identifiant seul, sans rien
    /// enregistrer (le cache les garde pour la pose qui suit). 400 <c>catalogue.youtube_invalid_link</c>, 422 <c>catalogue.youtube_video_not_found</c>,
    /// 503 <c>catalogue.youtube_unavailable</c>, <c>catalogue.youtube_quota_exceeded</c> ou <c>catalogue.youtube_not_configured</c>.
    /// </summary>
    [WolverinePost("/api/admin/catalogue/youtube/preview", OperationId = "previewVideo")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status503ServiceUnavailable)]
    public static VideoPreview Post(VideoLink request, [NotBody] VideoPreviewLookup lookup)
    {
        var video = lookup.Read!.Videos[lookup.VideoId!];
        var d = video.Details;
        return new VideoPreview(d.VideoId, d.Title, d.Channel, d.Views, d.DurationSeconds, d.PublishedAt, d.Embeddable, video.ReadAt);
    }
}

/// <summary>Ce que la pose a chargé : le candidat suivi, la configuration, l'identifiant lu et la lecture de la vidéo.</summary>
public sealed record SetVideoPlan(Candidate? Candidate, bool Configured, string? VideoId, VideoReadResult? Read);

public static class SetCandidateVideoEndpoint
{
    public static async Task<SetVideoPlan> LoadAsync(
        int id, VideoLink request, ICandidateStore candidates, VideoDetailsCache cache, IVideoDetailsSource source,
        IOptionsMonitor<ClipSearchOptions> options, CancellationToken ct)
    {
        var candidate = await candidates.FindCandidateAsync(id, ct);
        if (candidate is null)
            return new SetVideoPlan(null, true, null, null);
        if (!YoutubeAccess.IsConfigured(options, source))
            return new SetVideoPlan(candidate, false, null, null);
        if (!YouTubeLinks.TryParseVideoId(request.Value, out var videoId))
            return new SetVideoPlan(candidate, true, null, null);
        return new SetVideoPlan(candidate, true, videoId, await cache.GetAsync([videoId], ct));
    }

    public static ProblemDetails Validate(SetVideoPlan plan) => plan switch
    {
        { Candidate: null } => CatalogueProblems.CandidateNotFound(),
        { Configured: false } => CatalogueProblems.YoutubeNotConfigured(),
        { VideoId: null } => CatalogueProblems.YoutubeInvalidLink(),
        _ => YoutubeAccess.Problem(plan.VideoId!, plan.Read!) ?? WolverineContinue.NoProblems,
    };

    /// <summary>
    /// <c>PUT /api/admin/catalogue/candidates/{id}/video</c> <c>{ value }</c> : pose ce clip (adresse ou identifiant seul) sur le candidat : la vidéo
    /// doit exister chez YouTube, l'état devient « trouvé » et les essais repartent de zéro. Remplace un clip trouvé ou ambigu, et peut remplacer un
    /// clip retiré. Ne cherche jamais. Erreurs : celles de l'aperçu, plus 404 <c>catalogue.candidate_not_found</c>.
    /// </summary>
    [WolverinePut("/api/admin/catalogue/candidates/{id}/video", OperationId = "setCandidateVideo")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status503ServiceUnavailable)]
    public static CandidateVideoDetail Put(int id, VideoLink request, [NotBody] SetVideoPlan plan, TimeProvider time)
    {
        var candidate = plan.Candidate!;
        candidate.SetClip(plan.VideoId!, time.GetUtcNow());
        return ListCandidateVideosEndpoint.Detail(candidate.Id, plan.Read!.Videos[plan.VideoId!]);
    }
}

/// <summary>Le candidat dont on retire le clip (vide : inconnu).</summary>
public sealed record RemoveVideoPlan(Candidate? Candidate);

public static class RemoveCandidateVideoEndpoint
{
    public static async Task<RemoveVideoPlan> LoadAsync(int id, ICandidateStore candidates, CancellationToken ct) =>
        new(await candidates.FindCandidateAsync(id, ct));

    public static ProblemDetails Validate(RemoveVideoPlan plan) => plan.Candidate is null ? CatalogueProblems.CandidateNotFound() : WolverineContinue.NoProblems;

    /// <summary>
    /// <c>DELETE /api/admin/catalogue/candidates/{id}/video</c> : efface le clip du candidat et le marque « retiré » : il n'est plus cherché. Ne touche
    /// qu'à nos colonnes : permis même sans clé YouTube. 204 ; 404 <c>catalogue.candidate_not_found</c>.
    /// </summary>
    [WolverineDelete("/api/admin/catalogue/candidates/{id}/video", OperationId = "removeCandidateVideo")]
    [EmptyResponse]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public static void Delete(int id, [NotBody] RemoveVideoPlan plan, TimeProvider time) => plan.Candidate!.RemoveClip(time.GetUtcNow());
}

/// <summary>Ce que le bouton a chargé : clé présente et interrupteur général ouvert, et combien de candidats attendent leur recherche.</summary>
public sealed record YoutubeGate(bool Configured, int Targets, bool QuotaExhausted = false);

public static class FindClipsEndpoint
{
    public static async Task<YoutubeGate> LoadAsync(
        IOptionsMonitor<ClipSearchOptions> options, IVideoDetailsSource source, ICandidateStore candidates, SearchQuotaGate quota, CancellationToken ct)
    {
        if (!YoutubeAccess.IsConfigured(options, source))
            return new YoutubeGate(false, 0);
        if (quota.IsExhausted)
            return new YoutubeGate(true, 0, QuotaExhausted: true);
        return new YoutubeGate(true, await candidates.CountClipTargetsAsync(ct));
    }

    public static ProblemDetails Validate(YoutubeGate gate) =>
        !gate.Configured ? CatalogueProblems.YoutubeNotConfigured()
        : gate.QuotaExhausted ? CatalogueProblems.YoutubeQuotaExceeded()
        : WolverineContinue.NoProblems;

    /// <summary>
    /// <c>POST /api/admin/catalogue/youtube/find-clips</c> : le bouton de « Sources » : met un passage de recherche en file **en arrière-plan** (la requête ne
    /// l'attend pas : il peut durer plusieurs minutes), <c>FindClipsEnabled</c> ignoré (le message porte <c>Manual</c>). Rend <c>{ count }</c>, les candidats
    /// mis en file : ceux qui attendent une recherche, au plus <c>MaxSearchesPerRun</c> (le plafond du passage). Aucun candidat à chercher : <c>count</c>
    /// à zéro et aucun message. Deux clics de suite ne font pas deux passages en parallèle (un verrou de processus les sérialise ; le second ne trouve
    /// plus rien à chercher). 503 <c>catalogue.youtube_not_configured</c> sans clé ou interrupteur général fermé, 503 <c>catalogue.youtube_quota_exceeded</c> quand la porte
    /// du quota est fermée (le passage ne ferait rien), avant toute mise en file.
    /// </summary>
    [WolverinePost("/api/admin/catalogue/youtube/find-clips", OperationId = "findClips")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status503ServiceUnavailable)]
    public static (FindClipsResponse, OutgoingMessages) Post([NotBody] YoutubeGate gate, IOptionsMonitor<ClipSearchOptions> options)
    {
        var messages = new OutgoingMessages();
        if (gate.Targets > 0)
            messages.Add(new FindClipsInBackground(Manual: true));
        return (new FindClipsResponse(Math.Min(gate.Targets, options.CurrentValue.EffectiveMaxSearchesPerRun)), messages);
    }
}
