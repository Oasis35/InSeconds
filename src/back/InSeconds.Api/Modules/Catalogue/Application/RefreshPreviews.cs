using System.Diagnostics;
using Hangfire;
using InSeconds.Api.Infrastructure.Jobs;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Catalogue.Domain;
using InSeconds.Deezer;
using InSeconds.MusicBrainz;
using InSeconds.Waveform;
using Microsoft.Extensions.Options;
using Wolverine;
using Wolverine.Attributes;

namespace InSeconds.Api.Modules.Catalogue.Application;

/// <summary>
/// Recontrôle l'extrait (et met à jour le rang) de **tout le pool jouable**, cooldown compris : un mode peut tirer n'importe quel morceau
/// (à venir), pas seulement ceux que le défi de demain tirerait. Il (re)calcule aussi la forme des extraits dont elle manque, d'une ancienne
/// version ou périmée (Deezer a remplacé l'extrait : le nom du fichier a changé), avec l'adresse fraîche que le contrôle vient de lire. Il finit
/// par les genres d'album, puis par l'année de première sortie chez MusicBrainz (<see cref="MusicBrainzEnrichment"/>). Lancé
/// par la tâche <c>catalogue-refresh</c> chaque nuit, ou à la main depuis <c>/jobs</c> (c'est ainsi qu'on remplit les formes du pool existant).
/// </summary>
public sealed record RefreshPreviews;

/// <summary>Compte rendu de l'exécution, conservé par Hangfire et lu par <c>GET /api/admin/jobs/last-runs</c>.</summary>
/// <param name="Checked">Morceaux contrôlés.</param>
/// <param name="Updated">Morceaux dont l'état de l'extrait a changé.</param>
/// <param name="Failed">Morceaux dont Deezer n'a pas répondu (quota, panne) : leur état est inchangé.</param>
/// <param name="WaveformsComputed">Formes d'onde calculées pendant ce passage.</param>
/// <param name="WaveformsFailed">Formes qui n'ont pas pu l'être (extrait non téléchargé ou illisible) : reprises à la prochaine exécution.</param>
/// <param name="YearsCorrected">Années de sortie remplacées par une plus ancienne de MusicBrainz.</param>
/// <param name="YearsFailed">Morceaux dont MusicBrainz n'a pas répondu : repris à la prochaine exécution.</param>
public sealed record PreviewRefreshResult(int Checked, int Updated, int Failed, int WaveformsComputed = 0, int WaveformsFailed = 0, int YearsCorrected = 0, int YearsFailed = 0)
{
    /// <summary>
    /// Le compte rendu tel que la tâche le renvoie à Hangfire : un dictionnaire plutôt que le record lui-même, car
    /// Hangfire n'écrit pas les propriétés à zéro ("failed" serait absent d'une exécution sans échec). Les clés sont
    /// stables : le panneau technique de l'admin les lit.
    /// </summary>
    public Dictionary<string, int> ToReport() => new()
    {
        ["checked"] = Checked,
        ["updated"] = Updated,
        ["failed"] = Failed,
        ["waveforms"] = WaveformsComputed,
        ["waveformsFailed"] = WaveformsFailed,
        ["years"] = YearsCorrected,
        ["yearsFailed"] = YearsFailed,
    };
}

public static class RefreshPreviewsHandler
{
    // Plafond de lignes de journal « sans réponse » par passage : un quota épuisé touche tout le pool.
    private const int MaxUnansweredLogged = 50;

    // Pas de transaction Wolverine : le contrôle dure plusieurs minutes (lots espacés), une transaction ouverte pendant
    // les pauses retiendrait une connexion pour rien, et un seul enregistrement final perdrait tout si un morceau était
    // supprimé entre-temps. Chaque lot est enregistré tout de suite par le store (SaveRefreshedAsync).
    [NonTransactional]
    public static async Task<PreviewRefreshResult> Handle(
        RefreshPreviews command,
        ICatalogueStore store,
        ITrackMetadataSource deezer,
        IAlbumSource albums,
        IRecordingLookup musicBrainz,
        ITrackPoolUsage usage,
        WaveformCalculator waveforms,
        IWaveformLock waveformLock,
        CatalogueTelemetry telemetry,
        TimeProvider time,
        IOptionsMonitor<RefreshOptions> options,
        IOptionsMonitor<MusicBrainzOptions> musicBrainzOptions,
        ILogger<RefreshPreviews> logger,
        CancellationToken ct)
    {
        // Tout le pool, sauf les morceaux désactivés (jamais tirés par personne) : le cooldown n'exclut plus rien, car il n'est qu'une règle du
        // Daily. un mode peut tirer n'importe quel morceau ; le rang et l'extrait doivent être à jour partout.
        var candidates = await store.ListRefreshCandidatesAsync(ct);
        if (candidates.Count == 0)
        {
            CatalogueLog.NothingToRefresh(logger);
            return new PreviewRefreshResult(0, 0, 0);
        }

        // Relu à chaque contrôle (réglage en base, relu à chaud), une seule fois : la cadence ne change pas en cours de route.
        var settings = options.CurrentValue;
        var updated = 0;
        var failed = 0;
        var waveformsComputed = 0;
        var waveformsFailed = 0;

        // Le calcul des formes ne croise jamais celui d'un ajout (même quota Deezer) : on attend, au plus dix minutes, qu'un passage en cours finisse.
        // Passé ce délai, le contrôle des extraits a lieu sans les formes (reprises à la prochaine exécution).
        // Le verrou des formes ne dure que le temps des formes : les genres et MusicBrainz n'en ont pas besoin.
        var waveformLockHeld = await AcquireWaveformLockAsync(waveformLock, time, logger, ct);
        var waveformsStarted = Stopwatch.GetTimestamp();
        await using (waveformLockHeld)
        {
            if (waveformLockHeld is null)
                telemetry.Run(CatalogueTelemetry.SkippedBusy);

            await PacedBatches.RunAsync(candidates, settings, time, pauseBeforeFirst: false, (t, c) => deezer.GetTrackAsync(t.DeezerTrackId, c), async (batch, lookups) =>
            {
                var touched = new List<Track>();
                var changed = new HashSet<int>();

                for (var i = 0; i < batch.Count; i++)
                {
                    var applied = PreviewLookups.Apply(batch[i], lookups[i], time.GetUtcNow());
                    if (!applied.Answered)
                    {
                        // Deezer n'a pas répondu (quota, panne, service occupé) : l'état du morceau est inconnu, on n'y touche pas (piège 16).
                        if (++failed <= MaxUnansweredLogged)
                            CatalogueLog.PreviewCheckUnanswered(logger, batch[i].Id, batch[i].DeezerTrackId);
                        continue;
                    }

                    if (applied.Changed)
                        changed.Add(batch[i].Id);
                    touched.Add(batch[i]);
                }

                // Un morceau supprimé pendant le contrôle n'est pas enregistré, et n'est pas compté comme mis à jour.
                var saved = await store.SaveRefreshedAsync(touched, ct);
                updated += changed.Count(saved.Contains);

                // Les formes : avec l'adresse d'extrait que Deezer vient de donner (valable 15 min, piège 14), sans second appel. Une à une : un
                // téléchargement et un décodage à la fois, jamais en rafale.
                if (waveformLockHeld is null)
                    return;
                for (var i = 0; i < batch.Count; i++)
                {
                    if (lookups[i] is not TrackMetadataLookup.Found { Track.PreviewUrl: { Length: > 0 } url }
                        || !saved.Contains(batch[i].Id)
                        || PreviewFile.NameOf(url) is not { } file
                        || !batch[i].NeedsWaveform(WaveformFormat.CurrentVersion, file))
                        continue;

                    if (await waveforms.ComputeAsync(batch[i], url, ct) == WaveformOutcome.Computed)
                        waveformsComputed++;
                    else
                        waveformsFailed++;
                }
            }, ct);
        }

        CatalogueLog.RefreshCompleted(logger, candidates.Count, updated, failed);
        if (waveformsComputed + waveformsFailed > 0)
            CatalogueLog.WaveformsComputed(logger, waveformsComputed, waveformsFailed, 0, (long)Stopwatch.GetElapsedTime(waveformsStarted).TotalMilliseconds);
        if (waveformLockHeld is not null)
            telemetry.RunFinished(Stopwatch.GetElapsedTime(waveformsStarted), waveformsFailed);
        await RefreshGenresAsync(candidates, store, albums, time, settings, logger, ct);
        var (_, corrected, unanswered) = await MusicBrainzEnrichment.UpdateAsync(candidates, store, usage, musicBrainz, time, musicBrainzOptions.CurrentValue, logger, ct);
        return new PreviewRefreshResult(candidates.Count, updated, failed, waveformsComputed, waveformsFailed, corrected, unanswered);
    }

    private static readonly TimeSpan WaveformLockWait = TimeSpan.FromMinutes(10);

    private static readonly TimeSpan WaveformLockPoll = TimeSpan.FromSeconds(10);

    private static async Task<IAsyncDisposable?> AcquireWaveformLockAsync(IWaveformLock waveformLock, TimeProvider time, ILogger logger, CancellationToken ct)
    {
        var deadline = time.GetUtcNow() + WaveformLockWait;
        while (true)
        {
            var held = await waveformLock.TryAcquireAsync(ct);
            if (held is not null)
                return held;
            if (time.GetUtcNow() >= deadline)
            {
                CatalogueLog.WaveformsSkippedBusy(logger, (int)WaveformLockWait.TotalMinutes);
                return null;
            }

            await Task.Delay(WaveformLockPoll, time, ct);
        }
    }

    /// <summary>Un genre saisi à la main est relu chez Deezer après ce délai (au cas où Deezer en donne un entre-temps).</summary>
    private static readonly TimeSpan ManualGenreMaxAge = TimeSpan.FromDays(30);

    /// <summary>
    /// Rattrape les genres : **un appel par album** (pas par morceau) pour les albums dont les genres n'ont jamais été lus, lots espacés comme
    /// ceux des morceaux (quota Deezer, piège 16). Une réponse indisponible ne change rien (l'album sera repris au prochain contrôle) ;
    /// un album supprimé chez Deezer (800) n'a pas de genre et n'est plus redemandé. Les genres de l'album vont à tous ses morceaux du pool.
    /// </summary>
    private static async Task RefreshGenresAsync(
        IReadOnlyList<Track> candidates, ICatalogueStore store, IAlbumSource albums, TimeProvider time, RefreshOptions settings,
        ILogger logger, CancellationToken ct)
    {
        var pending = candidates
            .Where(t => t.AlbumId is not null && t.GenresNeedReading(time.GetUtcNow(), ManualGenreMaxAge))
            .Select(t => t.AlbumId!.Value)
            .Distinct()
            .ToList();
        if (pending.Count == 0)
            return;

        var failed = 0;
        // Le contrôle des morceaux vient de finir : la première série d'albums attend aussi, la cadence reste celle du réglage.
        await PacedBatches.RunAsync(pending, settings, time, pauseBeforeFirst: true, (id, c) => albums.GetAlbumAsync(id, c), async (batch, lookups) =>
        {
            for (var i = 0; i < batch.Count; i++)
            {
                switch (lookups[i])
                {
                    case AlbumLookup.Found found:
                        await store.SaveAlbumGenresAsync(batch[i], [.. found.Genres.Select(g => new GenreRef(g.Id, g.Name))], time.GetUtcNow(), ct);
                        break;
                    case AlbumLookup.NotFound:
                        await store.SaveAlbumGenresAsync(batch[i], [], time.GetUtcNow(), ct);
                        break;
                    default:
                        failed++;
                        break;
                }
            }
        }, ct);

        CatalogueLog.GenresRefreshed(logger, pending.Count, failed);
    }
}

/// <summary>Tâche <c>catalogue-refresh</c>, chaque soir à 23 h UTC, la veille de la génération du défi.</summary>
public sealed class RefreshPreviewsJob(IMessageBus bus) : IScheduledJob
{
    public const string Id = "catalogue-refresh";
    public const string DefaultCron = "0 23 * * *";

    // Le contrôle dure plusieurs minutes pour un grand pool (lots espacés, puis MusicBrainz : 15 min au plus) : jamais deux à la fois. Le
    // délai d'attente du verrou dépasse la durée d'un contrôle : la tâche de 23 h lancée pendant un contrôle manuel (depuis /jobs) attend
    // qu'il finisse au lieu d'échouer puis de repartir dix minutes plus tard.
    [DisableConcurrentExecution(timeoutInSeconds: 1800)]
    [AutomaticRetry(Attempts = 2, DelaysInSeconds = [600])]
    public async Task<object?> RunAsync(CancellationToken cancellationToken)
    {
        var result = await bus.InvokeAsync<PreviewRefreshResult>(new RefreshPreviews(), cancellationToken);
        // En file, après le pool : les candidats du sas qui n'ont pas encore leur fiche MusicBrainz.
        await bus.SendAsync(new BackfillCandidateMusicBrainz());
        return result.ToReport();
    }
}
