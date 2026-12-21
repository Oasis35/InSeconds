using InSeconds.Api.Infrastructure.Settings;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Catalogue.Domain;
using InSeconds.Deezer;
using Microsoft.Extensions.Options;
using Wolverine;
using Wolverine.Attributes;
using Wolverine.ErrorHandling;

namespace InSeconds.Api.Modules.Catalogue.Application;

/// <summary>
/// Réglages du remplacement automatique des extraits (<c>Catalogue:Substitution:*</c>), relus à chaud (piège 58). Fermé (défaut), rien n'est cherché ni
/// appliqué. Une valeur hors bornes retombe sur le défaut. Voir <c>.claude/rules/back/catalogue-deezer.md</c>.
/// </summary>
public sealed class SubstitutionOptions
{
    public const string Section = "Catalogue:Substitution";

    public const int DefaultMaxInlinePerRead = 40;
    public const int DefaultDurationToleranceSeconds = PlayableVersionFinder.DefaultDurationToleranceSeconds;
    public const int DefaultMaxPerBackgroundRun = 100;
    public const int DefaultDormantDays = 90;

    /// <summary>Interrupteur, fermé jusqu'à la recette au staging : fermé, ni recherche ni remplacement appliqué (refuser un couple marche toujours).</summary>
    [HotSetting(Group = "substitution")]
    public bool Enabled { get; set; }

    /// <summary>Recherches de version jouable faites au plus pendant la lecture d'une playlist (de 1 à 200) : au-delà, le reste va en arrière-plan. Lu par les modes (chantier B3).</summary>
    [HotSetting(Group = "substitution", Min = 1, Max = 200, Effective = nameof(EffectiveMaxInlinePerRead))]
    public int MaxInlinePerRead { get; set; } = DefaultMaxInlinePerRead;

    /// <summary>Écart de durée toléré entre l'original et une version proche, en secondes (de 1 à 60).</summary>
    [HotSetting(Group = "substitution", Min = 1, Max = 60, Effective = nameof(EffectiveDurationToleranceSeconds))]
    public int DurationToleranceSeconds { get; set; } = DefaultDurationToleranceSeconds;

    /// <summary>Titres cherchés au plus par message en arrière-plan (de 1 à 500) : chaque recherche prend un appel du quota Deezer partagé.</summary>
    [HotSetting(Group = "substitution", Min = 1, Max = 500, Effective = nameof(EffectiveMaxPerBackgroundRun))]
    public int MaxPerBackgroundRun { get; set; } = DefaultMaxPerBackgroundRun;

    /// <summary>Un remplacement actif que aucun mode n'a lu depuis ce nombre de jours est purgé la nuit (de 7 à 730) ; un couple refusé est gardé.</summary>
    [HotSetting(Group = "substitution", Min = 7, Max = 730, Effective = nameof(EffectiveDormantDays))]
    public int DormantDays { get; set; } = DefaultDormantDays;

    public int EffectiveMaxInlinePerRead => MaxInlinePerRead is >= 1 and <= 200 ? MaxInlinePerRead : DefaultMaxInlinePerRead;

    public int EffectiveDurationToleranceSeconds => DurationToleranceSeconds is >= 1 and <= 60 ? DurationToleranceSeconds : DefaultDurationToleranceSeconds;

    public int EffectiveMaxPerBackgroundRun => MaxPerBackgroundRun is >= 1 and <= 500 ? MaxPerBackgroundRun : DefaultMaxPerBackgroundRun;

    public int EffectiveDormantDays => DormantDays is >= 7 and <= 730 ? DormantDays : DefaultDormantDays;
}

/// <summary>Ce qu'un passage de recherche a donné. <see cref="Left"/> : titres laissés pour plus tard parce que Deezer n'a pas répondu.</summary>
public sealed record SubstitutionRunResult(int Resolved, int None, int Left);

/// <summary>
/// La recherche d'une version jouable pour des titres muets, au plus <c>max</c> à la fois, un par un. Chaque remplacement trouvé est enregistré tout de
/// suite. Deezer sans réponse (quota, panne) arrête le passage : rien n'est créé, refusé ni supprimé (piège 16) et les titres restants sont cherchés plus tard.
/// Aucune ligne pour « sans version » : un titre sans solution sera cherché de nouveau à la prochaine mise en file.
/// </summary>
public sealed class SubstitutionResolver(
    IPlayableVersionFinder finder, ISubstitutionStore store, IOptionsMonitor<SubstitutionOptions> options, TimeProvider time, ILogger<SubstitutionResolver> logger)
{
    public async Task<SubstitutionRunResult> ResolveAsync(IReadOnlyList<SubstitutionRequest> allRequests, SubstitutionOrigin origin, int max, CancellationToken ct)
    {
        // Relu au moment de traiter : un titre mis en file puis remplacé ou refusé entre-temps n'est plus cherché (un refus n'est jamais contourné par
        // un autre remplaçant, et un même titre en file deux fois ne coûte qu'un appel).
        var distinct = allRequests.GroupBy(r => r.OriginalDeezerTrackId).Select(g => g.First()).ToList();
        var known = await store.FindKnownOriginalsAsync([.. distinct.Select(r => r.OriginalDeezerTrackId)], ct);
        var requests = distinct.Where(r => !known.Contains(r.OriginalDeezerTrackId)).ToList();
        var tolerance = options.CurrentValue.EffectiveDurationToleranceSeconds;
        int resolved = 0, none = 0, handled = 0;
        foreach (var request in requests.Take(Math.Max(0, max)))
        {
            handled++;
            var query = new PlayableVersionQuery(request.OriginalDeezerTrackId, request.Artist, request.Title, request.DurationSeconds, request.Isrc, tolerance);
            switch (await finder.FindAsync(query, ct))
            {
                case PlayableVersionLookup.Found found:
                    var kind = found.Kind == InSeconds.Deezer.SubstitutionKind.SameIsrc ? Contracts.SubstitutionKind.SameIsrc : Contracts.SubstitutionKind.CloseVersion;
                    var track = found.Track;
                    var row = DeezerSubstitution.Create(
                        request.OriginalDeezerTrackId, request.Artist, request.Title, request.DurationSeconds,
                        track.DeezerTrackId, track.Artist, track.Title, track.AlbumId, track.DurationSeconds,
                        track.Isrc ?? request.Isrc, kind, origin, time.GetUtcNow());
                    if (await store.AddIfAbsentAsync(row, ct))
                    {
                        resolved++;
                        CatalogueLog.SubstitutionAdded(logger, request.OriginalDeezerTrackId, track.DeezerTrackId, kind.ToString(), origin.ToString());
                    }

                    break;
                case PlayableVersionLookup.NoneFound:
                    none++;
                    break;
                default:
                    var left = requests.Count - handled + 1;
                    CatalogueLog.SubstitutionsUnavailable(logger, resolved, none, left);
                    return new SubstitutionRunResult(resolved, none, left);
            }
        }

        return new SubstitutionRunResult(resolved, none, Math.Max(0, requests.Count - handled));
    }
}

/// <summary>Le message qui cherche, en arrière-plan, une version jouable pour ces titres muets (file locale <c>Sequential</c>).</summary>
public sealed record ResolveSubstitutions(IReadOnlyList<SubstitutionRequest> Requests, SubstitutionOrigin Origin);

public static class ResolveSubstitutionsHandler
{
    // Aucun rejeu automatique : chaque recherche prend un appel du quota Deezer ; les titres non traités sont remis en file par la lecture suivante.
    public static void Configure(Wolverine.Runtime.Handlers.HandlerChain chain) => chain.OnAnyException().MoveToErrorQueue();

    // Pas de transaction Wolverine : les recherches appellent Deezer (plusieurs secondes), chaque remplacement s'enregistre tout de suite par le store.
    [NonTransactional]
    public static async Task Handle(ResolveSubstitutions message, SubstitutionResolver resolver, IOptionsMonitor<SubstitutionOptions> options, CancellationToken ct)
    {
        var settings = options.CurrentValue;
        if (settings.Enabled)
            await resolver.ResolveAsync(message.Requests, message.Origin, settings.EffectiveMaxPerBackgroundRun, ct);
    }
}

/// <summary>Le contrat <see cref="ITrackSubstitutions"/> : lecture de la table, mise en file de la recherche, refus d'un couple.</summary>
public sealed class TrackSubstitutions(ISubstitutionStore store, IOptionsMonitor<SubstitutionOptions> options, TimeProvider time, IMessageBus bus, ILogger<TrackSubstitutions> logger)
    : ITrackSubstitutions
{
    public async Task<IReadOnlyDictionary<long, SubstitutionInfo>> ApplyAsync(IReadOnlyCollection<long> originalDeezerTrackIds, CancellationToken ct)
    {
        if (!options.CurrentValue.Enabled || originalDeezerTrackIds.Count == 0)
            return new Dictionary<long, SubstitutionInfo>();

        var ids = originalDeezerTrackIds.Distinct().ToList();
        var rows = await store.FindActiveAsync(ids, ct);
        await store.TouchReadAsync([.. rows.Select(r => r.OriginalDeezerTrackId)], time.GetUtcNow(), ct);
        return rows.ToDictionary(
            r => r.OriginalDeezerTrackId,
            r => new SubstitutionInfo(r.OriginalDeezerTrackId, r.ReplacementDeezerTrackId, r.Kind, r.ReplacementArtist, r.ReplacementTitle, r.ReplacementAlbumId, r.ReplacementDurationSeconds));
    }

    public async Task QueueAsync(IReadOnlyCollection<SubstitutionRequest> requests, SubstitutionOrigin origin, CancellationToken ct)
    {
        var settings = options.CurrentValue;
        if (!settings.Enabled || requests.Count == 0)
            return;

        var distinct = requests.GroupBy(r => r.OriginalDeezerTrackId).Select(g => g.First()).ToList();
        var known = await store.FindKnownOriginalsAsync([.. distinct.Select(r => r.OriginalDeezerTrackId)], ct);
        var todo = distinct.Where(r => !known.Contains(r.OriginalDeezerTrackId)).Take(settings.EffectiveMaxPerBackgroundRun).ToList();
        if (todo.Count == 0)
            return;

        CatalogueLog.SubstitutionsQueued(logger, todo.Count, origin.ToString());
        await bus.SendAsync(new ResolveSubstitutions(todo, origin));
    }

    public Task<bool> RejectAsync(long originalDeezerTrackId, CancellationToken ct) => store.RejectAsync(originalDeezerTrackId, time.GetUtcNow(), ct);
}
