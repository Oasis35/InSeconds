using InSeconds.Api.Modules.Catalogue.Domain;
using InSeconds.Deezer;
using InSeconds.MusicBrainz;
using Microsoft.Extensions.Options;
using Wolverine;
using Wolverine.Attributes;

namespace InSeconds.Api.Modules.Catalogue.Application;

// La fiche MusicBrainz des candidats du sas : reprise ou live, première sortie, pays de l'artiste, et l'identifiant pour ouvrir la fiche. Un
// indice pour l'admin, jamais une décision. Seul le code ISRC part. Requêtes espacées par la bibliothèque, donc par petits lots.

/// <summary>Demander à MusicBrainz la fiche de ces candidats (ceux qui ne l'ont pas encore).</summary>
/// <param name="FetchMissingIsrc">Redemander à Deezer le code d'un candidat qui n'en a pas : au contrôle de nuit seulement, une première lecture venant de le demander.</param>
public sealed record LookupCandidateMusicBrainz(IReadOnlyList<int> CandidateIds, bool FetchMissingIsrc = false);

public static class LookupCandidateMusicBrainzHandler
{
    // Un message tient sous le délai d'exécution de Wolverine (60 s), même quand « Vérifier » partage le rythme de MusicBrainz avec le pool :
    // le reste de la liste repart dans un message suivant.
    public const int BatchSize = 5;

    // Autant d'échecs de suite : MusicBrainz est en panne, le reste attendra la nuit suivante.
    private const int MaxConsecutiveFailures = 5;

    [NonTransactional]
    public static async Task<OutgoingMessages> Handle(
        LookupCandidateMusicBrainz message, ICandidateStore store, ITrackMetadataSource deezer, IRecordingLookup musicBrainz,
        TimeProvider time, ILogger<LookupCandidateMusicBrainz> logger, CancellationToken ct)
    {
        var outgoing = new OutgoingMessages();
        var candidates = await store.ListCandidatesForMusicBrainzAsync(
            [.. message.CandidateIds.Take(BatchSize)], time.GetUtcNow() - MusicBrainzEnrichment.RecheckAfter, ct);
        var found = 0;
        var asked = 0;
        var failures = 0;
        foreach (var candidate in candidates)
        {
            if (candidate.Isrc is null)
            {
                if (!message.FetchMissingIsrc)
                    continue;

                // Un candidat lu avant que le code soit gardé : Deezer le redonne. Sans réponse, il reste à demander (piège 16).
                var track = await deezer.GetTrackAsync(candidate.DeezerTrackId, ct);
                if (track is TrackMetadataLookup.Unavailable)
                    continue;
                candidate.RecordIsrc((track as TrackMetadataLookup.Found)?.Track.Isrc);
            }

            var lookup = candidate.Isrc is { } isrc ? await musicBrainz.LookupAsync(isrc, ct) : new RecordingLookup.NotFound();
            // Sans réponse, rien n'est noté. Un code qui échoue ne retient pas les suivants.
            if (lookup is RecordingLookup.Unavailable)
            {
                if (++failures == MaxConsecutiveFailures)
                    return outgoing;
                continue;
            }
            failures = 0;

            var recording = lookup as RecordingLookup.Found;
            candidate.RecordMusicBrainz(
                recording?.RecordingId, recording?.Year, recording?.Country, recording?.IsCover ?? false, recording?.IsLive ?? false, time.GetUtcNow());
            await store.SaveCandidateMusicBrainzAsync(candidate, ct);
            asked++;
            found += recording is null ? 0 : 1;
        }

        if (asked > 0)
            CatalogueLog.CandidateRecordingsRead(logger, asked, found);
        if (message.CandidateIds.Count > BatchSize)
            outgoing.Add(message with { CandidateIds = [.. message.CandidateIds.Skip(BatchSize)] });
        return outgoing;
    }
}

/// <summary>Mettre en file les candidats du sas sans fiche (contrôle nocturne) : ceux d'avant cette fonction, et ceux que MusicBrainz n'avait pas pu servir.</summary>
public sealed record BackfillCandidateMusicBrainz;

public static class BackfillCandidateMusicBrainzHandler
{
    public static async Task<OutgoingMessages> Handle(
        BackfillCandidateMusicBrainz message, ICandidateStore store, IOptionsMonitor<MusicBrainzOptions> options, TimeProvider time, CancellationToken ct)
    {
        var outgoing = new OutgoingMessages();
        var ids = await store.ListMusicBrainzCandidateIdsAsync(
            time.GetUtcNow() - MusicBrainzEnrichment.RecheckAfter, Math.Max(0, options.CurrentValue.MaxTracksPerRun), ct);
        if (ids.Count > 0)
        {
            // Mélangés : des codes qui échouent toujours ne doivent pas tenir la tête de la liste chaque nuit.
            int[] shuffled = [.. ids];
            Random.Shared.Shuffle(shuffled);
            outgoing.Add(new LookupCandidateMusicBrainz(shuffled, FetchMissingIsrc: true));
        }
        return outgoing;
    }
}
