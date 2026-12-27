using System.Diagnostics;
using System.Diagnostics.Metrics;
using InSeconds.Infrastructure.Observability;

namespace InSeconds.Api.Modules.Catalogue.Application;

/// <summary>
/// Métriques et traces du Catalogue (calcul des formes d'onde #474, lectures ratées de Spotify), pour le tableau Grafana « Exploitation » (prod seulement). Aucun
/// identifiant de morceau ni de playlist en étiquette (cardinalité bornée : le résultat ou la raison). Noms côté Prometheus : <c>inseconds_catalogue_waveforms_total</c> (par <c>outcome</c>),
/// <c>inseconds_catalogue_waveform_runs_total</c> (par <c>result</c>), <c>inseconds_catalogue_waveform_run_duration_seconds</c> et
/// <c>inseconds_catalogue_waveforms_missing</c> (les échecs du dernier passage) et <c>inseconds_catalogue_spotify_read_failures_total</c> (par <c>reason</c>). Un passage et chacun de ses morceaux
/// sont des spans de la source <see cref="TelemetrySources.Catalogue"/>.
/// </summary>
public sealed class CatalogueTelemetry
{
    public const string MeterName = "InSeconds.Catalogue";

    public const string WaveformsName = "inseconds.catalogue.waveforms";
    public const string RunsName = "inseconds.catalogue.waveform_runs";
    public const string RunDurationName = "inseconds.catalogue.waveform_run_duration";
    public const string MissingName = "inseconds.catalogue.waveforms_missing";
    public const string SpotifyFailuresName = "inseconds.catalogue.spotify_read_failures";

    /// <summary>Étiquette <c>reason</c> d'une lecture de Spotify ratée : code HTTP d'erreur, réseau, délai dépassé, ou page qui n'a plus la forme attendue.</summary>
    public const string SpotifyHttp = "http";
    public const string SpotifyNetwork = "network";
    public const string SpotifyTimeout = "timeout";
    public const string SpotifyUnreadable = "unreadable";

    /// <summary>Étiquette <c>result</c> d'un passage : fini, reporté (ajout récent ou autre calcul en cours), ou sauté faute de verrou (contrôle nocturne).</summary>
    public const string Completed = "completed";
    public const string Deferred = "deferred";
    public const string SkippedBusy = "skipped_busy";

    public static readonly ActivitySource Source = new(TelemetrySources.Catalogue);

    private readonly Counter<long> _waveforms;
    private readonly Counter<long> _runs;
    private readonly Histogram<double> _runDuration;
    private readonly Counter<long> _spotifyFailures;
    private long _missing;
    private readonly TimeProvider _time;
    private volatile SpotifyFailureResponse? _lastSpotifyFailure;

    public CatalogueTelemetry(IMeterFactory meterFactory, TimeProvider time)
    {
        _time = time;
        var meter = meterFactory.Create(MeterName);
        _waveforms = meter.CreateCounter<long>(WaveformsName, description: "Formes d'onde traitées, par résultat (outcome : computed, unavailable, failed).");
        _runs = meter.CreateCounter<long>(RunsName, description: "Passages de calcul des formes, par résultat (result : completed, deferred, skipped_busy).");
        _runDuration = meter.CreateHistogram<double>(RunDurationName, unit: "s", description: "Durée d'un passage de calcul des formes.");
        _spotifyFailures = meter.CreateCounter<long>(SpotifyFailuresName, description: "Lectures de la page Spotify ratées, par raison (reason : http, network, timeout, unreadable).");
        // Les séries partent de zéro : sans cela, increase() ne compte pas la première valeur après un démarrage.
        foreach (var reason in (string[])[SpotifyHttp, SpotifyNetwork, SpotifyTimeout, SpotifyUnreadable])
            _spotifyFailures.Add(0, new KeyValuePair<string, object?>("reason", reason));
        meter.CreateObservableGauge(MissingName, () => Interlocked.Read(ref _missing), description: "Formes en échec au dernier passage (extrait non téléchargé ou illisible), à 0 quand tout va bien.");
    }

    public void Waveform(WaveformOutcome outcome) =>
        _waveforms.Add(1, new KeyValuePair<string, object?>("outcome", outcome.ToString().ToLowerInvariant()));

    /// <summary>La dernière lecture de Spotify ratée depuis le démarrage de l'API, pour la page Système de l'admin ; vide s'il n'y en a pas eu.</summary>
    public SpotifyFailureResponse? LastSpotifyFailure => _lastSpotifyFailure;

    public void SpotifyReadFailed(string reason)
    {
        _lastSpotifyFailure = new SpotifyFailureResponse(_time.GetUtcNow(), reason);
        _spotifyFailures.Add(1, new KeyValuePair<string, object?>("reason", reason));
    }

    public void Run(string result) => _runs.Add(1, new KeyValuePair<string, object?>("result", result));

    public void RunFinished(TimeSpan duration, long missing)
    {
        _runs.Add(1, new KeyValuePair<string, object?>("result", Completed));
        _runDuration.Record(duration.TotalSeconds);
        Interlocked.Exchange(ref _missing, missing);
    }
}
