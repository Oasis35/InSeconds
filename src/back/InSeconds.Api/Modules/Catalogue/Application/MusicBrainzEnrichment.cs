using InSeconds.Api.Infrastructure.Settings;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Catalogue.Domain;
using InSeconds.MusicBrainz;

namespace InSeconds.Api.Modules.Catalogue.Application;

/// <summary>Le rattrapage de l'année de sortie et du pays de l'artiste par MusicBrainz, à la fin du contrôle nocturne.</summary>
public sealed class MusicBrainzOptions
{
    public const string Section = "Catalogue:MusicBrainz";

    [NotHotSetting("coupe-circuit du rattrapage, réglé en SQL")]
    public bool Enabled { get; set; } = true;

    /// <summary>Morceaux demandés par passage au plus (une requête toutes les 1,2 s au mieux : l'arrêt à 15 minutes peut couper avant 500).</summary>
    [NotHotSetting("durée du contrôle nocturne, réglée en SQL")]
    public int MaxTracksPerRun { get; set; } = 500;
}

internal static class MusicBrainzEnrichment
{
    // Une année de première sortie ne bouge pas, mais MusicBrainz se complète : on redemande au bout de six mois.
    internal static readonly TimeSpan RecheckAfter = TimeSpan.FromDays(180);

    // MusicBrainz en panne : inutile d'attendre le délai de chaque morceau restant.
    private const int MaxConsecutiveFailures = 10;

    // Un MusicBrainz lent ne doit pas mener le contrôle de 23 h au-delà de minuit.
    private static readonly TimeSpan MaxDuration = TimeSpan.FromMinutes(15);

    /// <summary>
    /// Demande, un par un, l'année et le pays des morceaux qui ont un code ISRC et ne sont pas vérifiés, les jamais vérifiés d'abord. Chaque réponse est
    /// enregistrée tout de suite. Sans réponse, le morceau reste à demander. Un morceau d'un défi en cours attend le passage suivant : son année
    /// (indice « décennie », réponses) ne change pas pendant qu'on le joue.
    /// </summary>
    public static async Task<(int Asked, int Corrected, int Unanswered)> UpdateAsync(
        IReadOnlyList<Track> tracks, ICatalogueStore store, ITrackPoolUsage usage, IRecordingLookup musicBrainz, TimeProvider time, MusicBrainzOptions options,
        ILogger logger, CancellationToken ct)
    {
        if (!options.Enabled)
            return (0, 0, 0);

        var due = tracks.Where(t => t.NeedsMusicBrainz(time.GetUtcNow(), RecheckAfter)).ToList();
        if (due.Count == 0)
            return (0, 0, 0);

        var used = await usage.GetAsync([.. due.Select(t => t.Id)], ct);
        // Les jamais vérifiés dans le désordre : des codes qui échouent à chaque fois ne restent pas en tête à arrêter l'étape.
        var pending = due
            .Where(t => !(used.TryGetValue(t.Id, out var use) && use.InCurrentChallenge))
            .OrderBy(t => t.MusicBrainzCheckedAt ?? DateTimeOffset.MinValue)
            .ThenBy(_ => Random.Shared.Next())
            .Take(Math.Max(0, options.MaxTracksPerRun))
            .ToList();
        var deadline = time.GetUtcNow() + MaxDuration;

        var asked = 0;
        var corrected = 0;
        var unanswered = 0;
        var consecutiveFailures = 0;
        foreach (var track in pending)
        {
            if (time.GetUtcNow() >= deadline)
                break;

            var lookup = await musicBrainz.LookupAsync(track.Isrc!, ct);
            asked++;
            if (lookup is RecordingLookup.Unavailable)
            {
                unanswered++;
                if (++consecutiveFailures >= MaxConsecutiveFailures)
                    break;
                continue;
            }

            consecutiveFailures = 0;
            var found = lookup as RecordingLookup.Found;
            var previous = track.ReleaseYear;
            var changed = track.RecordMusicBrainz(found?.Year, time.GetUtcNow(), found?.Country);
            if (await store.SaveMusicBrainzAsync(track, changed, ct) && changed)
            {
                corrected++;
                CatalogueLog.YearCorrected(logger, track.Id, previous, track.ReleaseYear);
            }
        }

        if (asked > 0)
            CatalogueLog.MusicBrainzCompleted(logger, asked, corrected, unanswered);
        return (asked, corrected, unanswered);
    }
}
