using InSeconds.Api.Modules.Catalogue.Domain;
using Microsoft.Extensions.Options;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Catalogue.Application;

/// <summary>Ce que le panneau technique de l'admin montre du pool.</summary>
/// <param name="MissingPreviewCount">Morceaux actifs dont Deezer n'a plus d'extrait (jamais tirés : à remplacer ou désactiver).</param>
/// <param name="MissingWaveformCount">
/// Morceaux actifs avec un extrait mais sans forme d'onde : le lecteur la calcule alors dans le navigateur, et le prochain passage
/// (<c>catalogue-refresh</c>, ou 15 min après un ajout) la rattrape (piège 50).
/// </param>
/// <param name="YoutubeQuotaResumesAt">
/// Quand la recherche des clips reprend, si YouTube a répondu « quota épuisé » (le prochain minuit heure du Pacifique) ; vide quand la porte est
/// ouverte. La porte vit en mémoire : un redémarrage de l'API la rouvre.
/// </param>
/// <param name="YoutubePendingCount">Candidats lus qui attendent la recherche de leur clip ; vide quand la fonction YouTube est fermée (piège 56).</param>
/// <param name="LastSuggestion">Le dernier passage de suggestion (bouton « Lancer maintenant » de Sources) depuis le démarrage de l'API ; vide s'il n'y en a pas eu.</param>
/// <param name="LastSpotifyFailure">La dernière lecture d'une page Spotify ratée depuis le démarrage de l'API ; vide s'il n'y en a pas eu.</param>
/// <param name="LastAppleMusicFailure">La même chose pour une page Apple Music.</param>
public sealed record CatalogueHealthResponse(
    int MissingPreviewCount, int MissingWaveformCount,
    DateTimeOffset? YoutubeQuotaResumesAt = null, int? YoutubePendingCount = null, LastSuggestionResponse? LastSuggestion = null,
    SourceFailureResponse? LastSpotifyFailure = null, SourceFailureResponse? LastAppleMusicFailure = null);

/// <summary>Une lecture ratée chez un service à convertir (Spotify, Apple Music) : quand, et pour quelle raison (<c>http</c>, <c>network</c>, <c>timeout</c>, <c>unreadable</c>). Ni lien ni titre (piège 36).</summary>
public sealed record SourceFailureResponse(DateTimeOffset At, string Reason);

/// <summary>Le dernier passage de suggestion : quand, combien de candidats déposés sur combien de morceaux vus, et si le sas plein l'a arrêté.</summary>
public sealed record LastSuggestionResponse(DateTimeOffset At, int Added, int Seen, bool SasFull);

/// <summary>
/// Le dernier passage de suggestion, gardé en mémoire (singleton) : le bouton de Sources n'est plus une tâche Hangfire, donc rien d'autre ne s'en
/// souvient. Un redémarrage de l'API l'efface ; aucune donnée de joueur.
/// </summary>
public sealed class LastSuggestionRun
{
    private volatile LastSuggestionResponse? _last;

    public LastSuggestionResponse? Last => _last;

    public void Record(DateTimeOffset at, SuggestionRunResult result) => _last = new LastSuggestionResponse(at, result.Added, result.Seen, result.SasFull);
}

public static class GetCatalogueHealthEndpoint
{
    /// <summary>
    /// <c>GET /api/admin/catalogue/health</c> : les morceaux sans extrait et ceux sans forme d'onde, lus en base, puis la file des clips YouTube
    /// (porte du quota, candidats en attente) et le dernier passage de suggestion.
    /// </summary>
    [WolverineGet("/api/admin/catalogue/health", OperationId = "getCatalogueHealth")]
    public static async Task<CatalogueHealthResponse> Get(
        ICatalogueQueries queries, ICandidateStore candidates, SearchQuotaGate gate, LastSuggestionRun lastSuggestion,
        CatalogueTelemetry telemetry, IOptionsMonitor<ClipSearchOptions> youtube, CancellationToken ct)
    {
        var health = await queries.GetHealthAsync(ct);
        var enabled = youtube.CurrentValue.Enabled;
        return health with
        {
            YoutubeQuotaResumesAt = enabled ? gate.ResumesAt : null,
            YoutubePendingCount = enabled ? await candidates.CountClipTargetsAsync(ct) : null,
            LastSuggestion = lastSuggestion.Last,
            LastSpotifyFailure = telemetry.LastSpotifyFailure,
            LastAppleMusicFailure = telemetry.LastAppleMusicFailure,
        };
    }
}
