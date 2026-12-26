using System.Net;
using System.Text.Json;
using MetaBrainz.Common;
using MetaBrainz.MusicBrainz;
using MetaBrainz.MusicBrainz.Interfaces.Entities;

namespace InSeconds.MusicBrainz;

/// <summary>
/// Lecture de MusicBrainz par la bibliothèque <c>MetaBrainz.MusicBrainz</c>, qui espace les requêtes d'une seconde. Sans clé ni compte :
/// seul le <c>User-Agent</c> dit qui appelle.
/// </summary>
internal sealed class MusicBrainzClient(HttpClient http) : IRecordingLookup
{
    public async Task<RecordingLookup> LookupAsync(string isrc, CancellationToken ct)
    {
        using var query = new Query(http, takeOwnership: false);
        try
        {
            var found = await query.LookupIsrcAsync(isrc, inc: Include.ArtistCredits | Include.WorkRelationships, cancellationToken: ct);
            // La plus ancienne : une réédition porte le même code et une date récente.
            var years = found.Recordings?.Select(r => r.FirstReleaseDate?.Year).OfType<int>().ToList();
            int? year = years is { Count: > 0 } ? years.Min() : null;
            // Le premier artiste crédité, le pays le plus fréquent : un enregistrement mal rattaché ne l'emporte pas.
            var country = found.Recordings?
                .Select(r => r.ArtistCredit is { Count: > 0 } credit ? credit[0].Artist?.Country : null)
                .Where(IsCountry)
                .GroupBy(c => c!, StringComparer.Ordinal)
                .OrderByDescending(g => g.Count())
                .ThenBy(g => g.Key, StringComparer.Ordinal)
                .FirstOrDefault()?.Key;
            // Une seule fiche est retenue : celle reliée à une œuvre (elle seule dit « reprise » ou « live »), la plus ancienne d'abord.
            var recording = found.Recordings?
                .OrderByDescending(r => Performances(r).Any())
                .ThenBy(r => r.FirstReleaseDate?.Year ?? int.MaxValue)
                .ThenBy(r => r.Id)
                .FirstOrDefault();
            if (recording is null)
                return new RecordingLookup.NotFound();

            var attributes = Performances(recording).SelectMany(p => p.Attributes ?? []).ToHashSet(StringComparer.Ordinal);
            return new RecordingLookup.Found(year, country, recording.Id, attributes.Contains("cover"), attributes.Contains("live"));
        }
        // 404 : code inconnu ; 400 : code que MusicBrainz refuse. Les deux sont des réponses, pas des pannes.
        catch (HttpError e) when (e.Status is HttpStatusCode.NotFound or HttpStatusCode.BadRequest)
        {
            return new RecordingLookup.NotFound();
        }
        catch (Exception e) when (e is HttpError or HttpRequestException or JsonException
            || (e is OperationCanceledException && !ct.IsCancellationRequested))
        {
            return new RecordingLookup.Unavailable();
        }
    }

    private static IEnumerable<IRelationship> Performances(IRecording recording) =>
        recording.Relationships?.Where(r => r.Type == "performance") ?? [];

    // MusicBrainz range aussi là des zones qui ne sont pas des pays (XW : le monde, XE : l'Europe). XK (Kosovo) en est un.
    private static bool IsCountry(string? code) =>
        code is { Length: 2 } && char.IsAsciiLetterUpper(code[0]) && char.IsAsciiLetterUpper(code[1]) && (code[0] != 'X' || code == "XK");
}
