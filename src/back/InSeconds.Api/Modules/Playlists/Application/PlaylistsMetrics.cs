using System.Diagnostics.Metrics;
using InSeconds.Api.Modules.Playlists.Domain;

namespace InSeconds.Api.Modules.Playlists.Application;

/// <summary>
/// Métriques OpenTelemetry du Blind test maison, lues par le tableau Grafana « Activité » (<c>deploy/grafana/</c>) : les vérifications de playlists par origine et par issue,
/// et l'état des extraits des pools stockés. Étiquettes à valeurs fixes (aucun identifiant de joueur, de playlist ni de morceau). Noms côté Prometheus :
/// <c>inseconds_playlists_source_checks_total{origin,outcome}</c> et <c>inseconds_playlists_pool_previews_total{state}</c>.
/// </summary>
public sealed class PlaylistsMetrics
{
    public const string MeterName = "InSeconds.Playlists";

    public const string SourceChecksName = "inseconds.playlists.source.checks";
    public const string PoolPreviewsName = "inseconds.playlists.pool.previews";

    /// <summary>Étiquette <c>outcome</c> d'une vérification.</summary>
    public const string Unchanged = "unchanged";
    public const string Changed = "changed";
    public const string Gone = "gone";
    public const string Unavailable = "unavailable";
    public const string Skipped = "skipped";

    /// <summary>Étiquette <c>state</c> d'un extrait vérifié dans un pool stocké.</summary>
    public const string Playable = "playable";
    public const string Silent = "silent";
    public const string Unanswered = "unanswered";

    private readonly Counter<long> _checks;
    private readonly Counter<long> _previews;

    public PlaylistsMetrics(IMeterFactory meterFactory)
    {
        var meter = meterFactory.Create(MeterName);
        _checks = meter.CreateCounter<long>(SourceChecksName, description: "Vérifications de playlists, par origine (origin) et issue (outcome).");
        _previews = meter.CreateCounter<long>(PoolPreviewsName, description: "Extraits vérifiés dans les pools stockés, par état (state).");

        // Une série neuve n'est pas comptée par increase() à son premier échantillon : chaque couple existe dès le démarrage.
        foreach (var origin in new[] { PlaylistKind.Deezer, PlaylistKind.Spotify, PlaylistKind.AppleMusic })
            foreach (var outcome in new[] { Unchanged, Changed, Gone, Unavailable, Skipped })
                _checks.Add(0, new KeyValuePair<string, object?>("origin", origin), new KeyValuePair<string, object?>("outcome", outcome));
        foreach (var state in new[] { Playable, Silent, Unanswered })
            _previews.Add(0, new KeyValuePair<string, object?>("state", state));
    }

    /// <param name="origin">Étiquette <c>origin</c> : le service de la playlist (<see cref="PlaylistKind"/>).</param>
    public void SourceChecked(string origin, string outcome) =>
        _checks.Add(1, new KeyValuePair<string, object?>("origin", origin), new KeyValuePair<string, object?>("outcome", outcome));

    public void PoolPreviews(string state, int count) => _previews.Add(count, new KeyValuePair<string, object?>("state", state));
}
