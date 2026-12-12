using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Catalogue.Domain;
using InSeconds.Deezer;
using Microsoft.Extensions.Options;

namespace InSeconds.Api.Modules.Catalogue.Application;

/// <summary>
/// La recherche de l'autocomplétion du jeu : l'index local d'abord (<see cref="ISuggestionIndex"/>), Deezer (cache compris) quand il ne connaît pas
/// assez de morceaux, et ce que l'index connaît quand Deezer ne répond pas. Les morceaux de Deezer enrichissent l'index ; le texte saisi n'est jamais
/// gardé (piège 36), seuls des morceaux le sont (piège 57).
/// </summary>
public sealed class SuggestionSearch(CachedTrackSearch search, ISuggestionIndex index, IOptionsMonitor<SuggestionIndexOptions> options)
{
    public async Task<IReadOnlyList<TrackSuggestion>> SearchAsync(string query, CancellationToken ct)
    {
        var settings = options.CurrentValue;
        IReadOnlyList<TrackSuggestion> local = [];
        if (settings.Enabled)
        {
            local = ToSuggestions(await index.SearchAsync(query, SearchTracksEndpoint.ResultLimit, ct));
            if (local.Count >= settings.EffectiveMinLocalResults())
                return local;
        }

        // Deezer indisponible : l'autocomplétion se tait simplement (ou rend ce que l'index connaît), le joueur peut toujours taper sa réponse.
        if (await search.SearchAsync(query, SearchTracksEndpoint.FetchLimit, ct) is not SearchLookup.Found found)
            return local;

        if (settings.Enabled)
            await index.RememberAsync(ToEntries(found.Tracks), ct);

        return SearchTracksEndpoint.CleanAndDeduplicate(found.Tracks);
    }

    private static IReadOnlyList<TrackSuggestion> ToSuggestions(IReadOnlyList<SuggestionEntry> entries) =>
        entries.Select(entry => new TrackSuggestion(entry.Artist, entry.Title)).ToList();

    /// <summary>Les morceaux d'une réponse de Deezer tels que l'index les garde : titre nettoyé, rang de Deezer.</summary>
    private static IReadOnlyList<SuggestionEntry> ToEntries(IReadOnlyList<DeezerTrack> tracks) =>
        tracks.Select(track => new SuggestionEntry(track.Artist, TrackTitles.CleanDisplayTitle(track.Title), track.Rank)).ToList();
}
