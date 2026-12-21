using System.Diagnostics.Metrics;

namespace InSeconds.Deezer;

/// <summary>
/// Métriques OpenTelemetry du client Deezer, pour surveiller le quota (piège 16) et la mémoire des adresses d'extrait (piège 14) : des
/// compteurs plutôt que des regex sur les journaux. Étiquettes à valeurs fixes, jamais un identifiant de morceau ni de joueur. Côté Prometheus :
/// <c>inseconds_deezer_requests_total{outcome}</c>, <c>inseconds_deezer_budget_wait_seconds_bucket</c>, <c>inseconds_deezer_preview_cache_total{result}</c>.
/// </summary>
/// <remarks>
/// <c>stored</c> et <c>not_kept</c> s'ajoutent à <c>miss</c> dans le même compteur : un ratio de hits se calcule en <c>hit / (hit + joined + miss)</c>, jamais en
/// sommant toutes les étiquettes. <c>miss</c> peut être surcompté de quelques unités sous forte concurrence (deux demandes qui créent la même entrée en même temps).
/// </remarks>
public sealed class DeezerMetrics
{
    public const string MeterName = "InSeconds.Deezer";

    public const string RequestsName = "inseconds.deezer.requests";
    public const string BudgetWaitName = "inseconds.deezer.budget_wait";
    public const string PreviewCacheName = "inseconds.deezer.preview_cache";
    public const string SubstitutionName = "inseconds.deezer.substitution";

    /// <summary>Étiquette <c>result</c> d'une recherche de version jouable : même ISRC, version proche, aucune version, ou Deezer n'a pas répondu.</summary>
    public const string SameIsrc = "same_isrc";
    public const string CloseVersion = "close_version";
    public const string NoneFound = "none";
    public const string Unavailable = "unavailable";

    /// <summary>Étiquette <c>outcome</c> d'un appel à l'API : parti tout de suite, parti après avoir attendu dans la file, ou refusé (budget épuisé).</summary>
    public const string Passed = "passed";
    public const string Queued = "queued";
    public const string Refused = "refused";

    /// <summary>Étiquette <c>result</c> d'une demande d'adresse d'extrait : en mémoire, demande partagée avec une autre, demande à Deezer.</summary>
    public const string Hit = "hit";
    public const string Joined = "joined";
    public const string Miss = "miss";

    /// <summary>Après une demande à Deezer : l'adresse a été gardée, ou pas (sans date lisible, ou trop proche de son expiration).</summary>
    public const string Stored = "stored";
    public const string NotKept = "not_kept";

    // Attentes dans la file : de quelques centièmes de seconde jusqu'au délai de 4 s d'une tentative.
    private static readonly IReadOnlyList<double> WaitBuckets = [0.05, 0.1, 0.25, 0.5, 1, 2, 4];

    private readonly Counter<long> _requests;
    private readonly Histogram<double> _budgetWait;
    private readonly Counter<long> _previewCache;
    private readonly Counter<long> _substitution;

    public DeezerMetrics(IMeterFactory meterFactory)
    {
        ArgumentNullException.ThrowIfNull(meterFactory);
        var meter = meterFactory.Create(MeterName);
        _requests = meter.CreateCounter<long>(RequestsName, description: "Appels à l'API de Deezer, par issue du budget (passed, queued, refused).");
        _budgetWait = meter.CreateHistogram<double>(BudgetWaitName, unit: "s", description: "Attente dans la file du budget d'appels, pour les appels qui ont attendu.",
            advice: new InstrumentAdvice<double> { HistogramBucketBoundaries = WaitBuckets });
        _previewCache = meter.CreateCounter<long>(PreviewCacheName, description: "Demandes d'adresse d'extrait : hit, joined, miss, puis stored ou not_kept après un miss.");
        _substitution = meter.CreateCounter<long>(SubstitutionName, description: "Recherches d'une version jouable d'un titre sans extrait : same_isrc, close_version, none, unavailable.");

        // Chaque série existe à zéro dès le démarrage : sans cela, `increase()` de Prometheus ne compte pas la première valeur de chaque démarrage
        // (un premier refus passerait inaperçu dans le tableau Grafana).
        foreach (var outcome in new[] { Passed, Queued, Refused })
            _requests.Add(0, new KeyValuePair<string, object?>("outcome", outcome));
        foreach (var result in new[] { Hit, Joined, Miss, Stored, NotKept })
            _previewCache.Add(0, new KeyValuePair<string, object?>("result", result));
        foreach (var result in new[] { SameIsrc, CloseVersion, NoneFound, Unavailable })
            _substitution.Add(0, new KeyValuePair<string, object?>("result", result));
    }

    public void Request(string outcome) => _requests.Add(1, new KeyValuePair<string, object?>("outcome", outcome));

    public void BudgetWait(TimeSpan waited) => _budgetWait.Record(waited.TotalSeconds);

    public void PreviewCache(string result) => _previewCache.Add(1, new KeyValuePair<string, object?>("result", result));

    public void Substitution(string result) => _substitution.Add(1, new KeyValuePair<string, object?>("result", result));
}
