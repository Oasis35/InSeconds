using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Catalogue.Domain;
using Microsoft.AspNetCore.Mvc;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Catalogue.Application;

/// <summary>Un morceau à comparer à un candidat : au pool, ou un autre candidat du sas qui lui ressemble.</summary>
/// <param name="Id">Identifiant du morceau au pool, ou du candidat quand <paramref name="InSas"/>.</param>
/// <param name="Match"><c>title</c> (même artiste, même titre), <c>recording</c> (même enregistrement, ISRC) ou vide : seulement du même artiste.</param>
/// <param name="UsageCount">Les apparitions dans un défi, tous modes confondus ; 0 : jamais joué.</param>
/// <param name="LastUsedDate">Le dernier jour où il a servi ; vide : jamais, ou aucun mode ne le date.</param>
public sealed record ArtistTrack(
    int Id, long DeezerTrackId, string Artist, string Title, int? ReleaseYear, string? Match, bool InSas, int UsageCount, DateOnly? LastUsedDate);

public sealed record CandidateArtistTracks(IReadOnlyList<ArtistTrack> Tracks);

/// <summary>Ce que la liste de l'artiste a chargé : le candidat, puis le pool et le sas.</summary>
public sealed record ArtistTracksPlan(Candidate? Candidate, IReadOnlyList<TrackIdentity> Pool, IReadOnlyList<TrackIdentity> Sas);

public static class GetCandidateArtistTracksEndpoint
{
    public static async Task<ArtistTracksPlan> LoadAsync(int id, ICandidateStore store, ICatalogueQueries queries, CancellationToken ct)
    {
        var candidate = await store.FindCandidateAsync(id, ct);
        return candidate is null
            ? new ArtistTracksPlan(null, [], [])
            : new ArtistTracksPlan(candidate, await queries.ListPoolIdentitiesAsync(ct), await queries.ListSasIdentitiesAsync(ct));
    }

    public static ProblemDetails Validate(ArtistTracksPlan plan) =>
        plan.Candidate is null ? CatalogueProblems.CandidateNotFound() : WolverineContinue.NoProblems;

    /// <summary>
    /// <c>GET /api/admin/catalogue/candidates/{id}/artist-tracks</c> : les morceaux du pool du même artiste que ce candidat (désactivés compris), et ce
    /// qui lui ressemble ailleurs (autre nom d'artiste au même ISRC, autre candidat du sas). Les proches d'abord, puis par titre. Vide pour un
    /// candidat pas encore lu. 404 <c>catalogue.candidate_not_found</c>.
    /// </summary>
    [WolverineGet("/api/admin/catalogue/candidates/{id}/artist-tracks", OperationId = "getCandidateArtistTracks")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public static async Task<CandidateArtistTracks> Get([NotBody] ArtistTracksPlan plan, ITrackPoolUsage usage, CancellationToken ct)
    {
        var candidate = plan.Candidate!;
        if (candidate.Artist is not { Length: > 0 } artist || candidate.Title is not { Length: > 0 } title)
            return new CandidateArtistTracks([]);

        var me = new TrackIdentity(candidate.Id, candidate.DeezerTrackId, artist, title, candidate.ReleaseYear, candidate.Isrc);
        var artistKey = TrackNameKey.OfArtist(artist);
        var pool = plan.Pool
            .Select(t => (Track: t, Match: CandidateSimilarity.Match(me, t)))
            .Where(t => t.Match != TrackMatch.None || (artistKey.Length > 0 && TrackNameKey.OfArtist(t.Track.Artist) == artistKey))
            .ToList();
        var sas = plan.Sas
            .Where(t => t.Id != candidate.Id && t.DeezerTrackId != candidate.DeezerTrackId)
            .Select(t => (Track: t, Match: CandidateSimilarity.Match(me, t)))
            .Where(t => t.Match != TrackMatch.None);

        var usages = await usage.GetByModeAsync([.. pool.Select(t => t.Track.Id)], ct);
        ArtistTrack ToItem((TrackIdentity Track, TrackMatch Match) t, bool inSas)
        {
            var modes = inSas ? [] : usages.GetValueOrDefault(t.Track.Id) ?? [];
            return new ArtistTrack(
                t.Track.Id, t.Track.DeezerTrackId, t.Track.Artist, t.Track.Title, t.Track.ReleaseYear, Name(t.Match), inSas,
                modes.Sum(m => m.Usage.UsageCount), modes.Max(m => m.Usage.LastUsedDate));
        }

        return new CandidateArtistTracks(
        [
            .. pool.Select(t => ToItem(t, false)).Concat(sas.Select(t => ToItem(t, true)))
                .OrderBy(t => t.Match is null).ThenBy(t => t.InSas).ThenBy(t => t.Title, StringComparer.OrdinalIgnoreCase).ThenBy(t => t.Id),
        ]);
    }

    private static string? Name(TrackMatch match) => match switch
    {
        TrackMatch.Title => "title",
        TrackMatch.Recording => "recording",
        _ => null,
    };
}
