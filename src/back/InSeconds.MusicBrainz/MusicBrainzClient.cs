using System.Net;
using System.Text.Json;
using MetaBrainz.Common;
using MetaBrainz.MusicBrainz;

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
            var found = await query.LookupIsrcAsync(isrc, cancellationToken: ct);
            // La plus ancienne : une réédition porte le même code et une date récente.
            var years = found.Recordings?.Select(r => r.FirstReleaseDate?.Year).OfType<int>().ToList();
            return years is { Count: > 0 } ? new RecordingLookup.Found(years.Min()) : new RecordingLookup.NotFound();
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
}
