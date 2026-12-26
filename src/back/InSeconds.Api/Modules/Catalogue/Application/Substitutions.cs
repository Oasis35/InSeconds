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
/// Réglages du remplacement automatique des extraits (<c>Catalogue:Substitution:*</c>), relus à chaud (piège 58). Toujours actif : aucun interrupteur
/// (la création d'une playlist est déjà réservée aux comptes qui ont accès au mode). Une valeur hors bornes retombe sur le défaut. Voir <c>.claude/rules/back/catalogue-remplacements.md</c>.
/// </summary>
public sealed class SubstitutionOptions
{
    public const string Section = "Catalogue:Substitution";

    public const int DefaultMaxInlinePerRead = 40;
    public const int DefaultDurationToleranceSeconds = PlayableVersionFinder.DefaultDurationToleranceSeconds;
    public const int DefaultMaxPerBackgroundRun = 100;
    public const int DefaultBatchPauseSeconds = 2;
    public const int MaxBatchPauseSeconds = 5;
    /// <summary>730 jours (le maximum) tant qu'on mesure la robustesse des remplacements : on ne nettoie pas pour l'instant. À redescendre (90) une fois le système rodé.</summary>
    public const int DefaultDormantDays = 730;

    /// <summary>Recherches de version jouable faites au plus pendant la lecture d'une playlist (à partir de 1, sans plafond) : au-delà, le reste va en arrière-plan. Lu par les modes (chantier B3).</summary>
    [HotSetting(Group = "substitution", Min = 1, Effective = nameof(EffectiveMaxInlinePerRead))]
    public int MaxInlinePerRead { get; set; } = DefaultMaxInlinePerRead;

    /// <summary>Écart de durée toléré entre l'original et une version proche, en secondes (de 1 à 60).</summary>
    [HotSetting(Group = "substitution", Min = 1, Max = 60, Effective = nameof(EffectiveDurationToleranceSeconds))]
    public int DurationToleranceSeconds { get; set; } = DefaultDurationToleranceSeconds;

    /// <summary>Titres cherchés au plus par lot en arrière-plan (à partir de 1, sans plafond) : les lots s'enchaînent tout seuls, séparés de <see cref="BatchPauseSeconds"/> ; chaque recherche prend un à trois appels du quota Deezer partagé.</summary>
    [HotSetting(Group = "substitution", Min = 1, Effective = nameof(EffectiveMaxPerBackgroundRun))]
    public int MaxPerBackgroundRun { get; set; } = DefaultMaxPerBackgroundRun;

    /// <summary>Pause entre deux lots de recherches, en secondes (de 0 à 5 : elle se prend dans le message du lot, qui doit finir en moins de 60 s, soit 6 s de lot, 45 s au plus pour la recherche commencée juste avant, et cette pause), pour laisser passer le jeu sur le quota Deezer partagé.</summary>
    [HotSetting(Group = "substitution", Min = 0, Max = MaxBatchPauseSeconds, Effective = nameof(EffectiveBatchPauseSeconds))]
    public int BatchPauseSeconds { get; set; } = DefaultBatchPauseSeconds;

    /// <summary>Un remplacement actif que aucun mode n'a lu depuis ce nombre de jours est purgé la nuit (de 7 à 730) ; un couple refusé et une ligne relue ou choisie par l'admin sont gardés.</summary>
    [HotSetting(Group = "substitution", Min = 7, Max = 730, Effective = nameof(EffectiveDormantDays))]
    public int DormantDays { get; set; } = DefaultDormantDays;

    public int EffectiveMaxInlinePerRead => MaxInlinePerRead >= 1 ? MaxInlinePerRead : DefaultMaxInlinePerRead;

    public int EffectiveDurationToleranceSeconds => DurationToleranceSeconds is >= 1 and <= 60 ? DurationToleranceSeconds : DefaultDurationToleranceSeconds;

    public int EffectiveMaxPerBackgroundRun => MaxPerBackgroundRun >= 1 ? MaxPerBackgroundRun : DefaultMaxPerBackgroundRun;

    public int EffectiveBatchPauseSeconds => BatchPauseSeconds is >= 0 and <= MaxBatchPauseSeconds ? BatchPauseSeconds : DefaultBatchPauseSeconds;

    public int EffectiveDormantDays => DormantDays is >= 7 and <= 730 ? DormantDays : DefaultDormantDays;
}

/// <summary>
/// La mémoire (en processus, 24 h, bornée) des titres cherchés sans trouver de version jouable : sans elle, chaque lecture d'une playlist remettrait en file la
/// même recherche, jusqu'à trois appels du quota Deezer partagé à chaque fois (piège 16). Jamais une panne de Deezer : seule une réponse « sans version » s'y note. Rien n'est
/// écrit en base ; un redémarrage l'oublie, le titre est alors cherché une fois de plus.
/// </summary>
public sealed class SubstitutionAttempts(TimeProvider time)
{
    public static readonly TimeSpan Retention = TimeSpan.FromHours(24);

    /// <summary>Au-delà, les entrées périmées sont retirées, puis, s'il en reste trop, tout est oublié (une borne dure, jamais une fuite).</summary>
    public const int MaxEntries = 20_000;

    private readonly System.Collections.Concurrent.ConcurrentDictionary<long, (DateTimeOffset At, bool Refused)> _none = new();

    /// <summary>Oublie les recherches sans succès de ces titres : ils seront cherchés de nouveau.</summary>
    public void Forget(IEnumerable<long> originalDeezerTrackIds)
    {
        foreach (var id in originalDeezerTrackIds)
            _none.TryRemove(id, out _);
    }

    public bool RecentlyNone(long originalDeezerTrackId) => NoneAt(originalDeezerTrackId) is not null;

    /// <summary>Quand ce titre a été cherché sans succès, s'il l'a été depuis moins de 24 h.</summary>
    public DateTimeOffset? NoneAt(long originalDeezerTrackId) =>
        _none.TryGetValue(originalDeezerTrackId, out var miss) && time.GetUtcNow() - miss.At < Retention ? miss.At : null;

    private readonly System.Collections.Concurrent.ConcurrentDictionary<long, DateTimeOffset> _retrying = new();

    /// <summary>Réserve la relance d'un titre : <c>false</c> si une relance l'attend déjà, pour que les lectures d'une panne n'en empilent pas.</summary>
    public bool TryClaimRetry(long originalDeezerTrackId, TimeSpan expiry)
    {
        var now = time.GetUtcNow();
        if (_retrying.TryGetValue(originalDeezerTrackId, out var until) && until > now)
            return false;

        _retrying[originalDeezerTrackId] = now + expiry;
        return true;
    }

    public void ReleaseRetry(IEnumerable<long> originalDeezerTrackIds)
    {
        foreach (var id in originalDeezerTrackIds)
            _retrying.TryRemove(id, out _);
    }

    /// <summary>Pourquoi ce titre est resté sans solution : <c>true</c>, des versions refusées ; <c>false</c>, rien chez Deezer ; <c>null</c>, pas cherché depuis 24 h.</summary>
    public bool? RefusedOf(long originalDeezerTrackId) =>
        _none.TryGetValue(originalDeezerTrackId, out var miss) && time.GetUtcNow() - miss.At < Retention ? miss.Refused : null;

    public void NoteNone(long originalDeezerTrackId, bool refused = false)
    {
        var now = time.GetUtcNow();
        if (_none.Count >= MaxEntries)
        {
            foreach (var (id, miss) in _none)
                if (now - miss.At >= Retention)
                    _none.TryRemove(id, out _);
            if (_none.Count >= MaxEntries)
                _none.Clear();
        }

        _none[originalDeezerTrackId] = (now, refused);
    }
}

/// <summary>
/// Ce qu'un passage de recherche a donné. <see cref="Rest"/> : les titres laissés pour plus tard (lot plein, durée du passage atteinte, ou Deezer qui n'a pas répondu).
/// </summary>
public sealed record SubstitutionRunResult(int Resolved, int None, IReadOnlyList<SubstitutionRequest> Rest, bool Unavailable = false)
{
    /// <summary>Ce que ce passage a donné, titre par titre.</summary>
    public IReadOnlyList<SearchedTitle> Searched { get; init; } = [];

    public int Left => Rest.Count;
}

/// <summary>
/// La recherche d'une version jouable pour des titres muets, au plus <c>max</c> à la fois et pendant une durée bornée, un par un. Chaque remplacement trouvé est enregistré tout de
/// suite. Deezer sans réponse (quota, panne) arrête le passage : rien n'est créé, refusé ni supprimé (piège 16) et les titres restants sont cherchés plus tard.
/// Aucune ligne pour « sans version » : le titre est noté 24 h en mémoire (<see cref="SubstitutionAttempts"/>), puis cherché de nouveau.
/// </summary>
public sealed class SubstitutionResolver(
    IPlayableVersionFinder finder, ISubstitutionStore store, IOptionsMonitor<SubstitutionOptions> options, TimeProvider time, SubstitutionAttempts attempts,
    SubstitutionActivity activity, ILogger<SubstitutionResolver> logger)
{
    /// <summary>
    /// La durée au-delà de laquelle un passage ne commence plus de recherche : Wolverine coupe un message à 60 s, et une seule recherche peut en prendre 45 (trois appels de 15 s au plus,
    /// <see cref="PlayableVersionFinder.MaxCalls"/>), plus la pause.
    /// </summary>
    public static readonly TimeSpan MaxRunDuration = TimeSpan.FromSeconds(6);

    /// <summary>La même limite pour une recherche faite dans une requête HTTP (<c>prepare</c>), que Wolverine ne coupe pas.</summary>
    public static readonly TimeSpan MaxInlineDuration = TimeSpan.FromSeconds(20);

    /// <summary>
    /// Ceux de ces titres qui restent à chercher : ni remplacés, ni refusés, ni cherchés sans succès depuis moins de 24 h, ni eux-mêmes la version jouable d'un autre. La seule
    /// définition : la file, la recherche et l'écran de l'admin s'en servent.
    /// </summary>
    public async Task<IReadOnlySet<long>> LeftAsync(IReadOnlyCollection<long> originalIds, CancellationToken ct)
    {
        var known = await store.FindKnownOriginalsAsync(originalIds, ct);
        var replacements = await store.FindActiveReplacementsAsync(originalIds, ct);
        return originalIds.Where(id => !known.Contains(id) && !replacements.Contains(id) && !attempts.RecentlyNone(id)).ToHashSet();
    }

    public async Task<SubstitutionRunResult> ResolveAsync(
        IReadOnlyList<SubstitutionRequest> allRequests, SubstitutionOrigin origin, int max, TimeSpan maxDuration, CancellationToken ct)
    {
        // Relu au moment de traiter : un titre mis en file puis remplacé ou refusé entre-temps n'est plus cherché (un refus n'est jamais contourné par
        // un autre remplaçant, et un même titre en file deux fois ne coûte qu'un appel).
        var distinct = allRequests.GroupBy(r => r.OriginalDeezerTrackId).Select(g => g.First()).ToList();
        var left = await LeftAsync([.. distinct.Select(r => r.OriginalDeezerTrackId)], ct);
        var requests = distinct.Where(r => left.Contains(r.OriginalDeezerTrackId)).ToList();
        var tolerance = options.CurrentValue.EffectiveDurationToleranceSeconds;
        var started = time.GetTimestamp();
        int resolved = 0, none = 0, handled = 0;
        var searched = new List<SearchedTitle>();
        foreach (var request in requests.Take(Math.Max(0, max)))
        {
            if (handled > 0 && time.GetElapsedTime(started) >= maxDuration)
                break;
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
                        track.Isrc ?? request.Isrc, kind, origin, time.GetUtcNow(),
                        (int?)found.Step, string.Join(',', PlayableVersionFinder.Reasons(request.Artist, request.Title, request.DurationSeconds, track.Artist, track.Title, track.DurationSeconds)));
                    if (await store.AddIfAbsentAsync(row, ct))
                    {
                        resolved++;
                        searched.Add(new SearchedTitle(request.OriginalDeezerTrackId, request.Artist, request.Title, Replaced: true, track.Artist, track.Title));
                        CatalogueLog.SubstitutionAdded(logger, request.OriginalDeezerTrackId, track.DeezerTrackId, kind.ToString(), origin.ToString());
                    }

                    break;
                case PlayableVersionLookup.NoneFound missed:
                    none++;
                    attempts.NoteNone(request.OriginalDeezerTrackId, missed.Refused);
                    searched.Add(new SearchedTitle(request.OriginalDeezerTrackId, request.Artist, request.Title, Replaced: false));
                    break;
                default:
                    var unanswered = requests.Skip(handled - 1).ToList();
                    CatalogueLog.SubstitutionsUnavailable(logger, resolved, none, unanswered.Count);
                    return new SubstitutionRunResult(resolved, none, unanswered, Unavailable: true) { Searched = searched };
            }

            activity.Settled([request.OriginalDeezerTrackId]);
        }

        return new SubstitutionRunResult(resolved, none, [.. requests.Skip(handled)]) { Searched = searched };
    }
}

/// <summary>
/// Le message qui cherche, en arrière-plan, une version jouable pour ces titres muets (file locale <c>Sequential</c>, durable : un redémarrage ne le perd pas). Il ne traite
/// qu'un lot, le reste repart dans un nouveau message. <paramref name="DeezerPlaylistId"/> : la playlist Deezer d'où ils viennent, s'il y en a une.
/// </summary>
public sealed record ResolveSubstitutions(
    IReadOnlyList<SubstitutionRequest> Requests, SubstitutionOrigin Origin, long? DeezerPlaylistId = null, IReadOnlyList<SearchedTitle>? Searched = null, int Retries = 0);

public static class ResolveSubstitutionsHandler
{
    /// <summary>Après un Deezer sans réponse, la recherche repart d'elle-même, au plus ce nombre de fois de suite.</summary>
    public const int MaxRetries = 3;

    public static readonly TimeSpan RetryDelay = TimeSpan.FromMinutes(5);

    // Pas de rejeu Wolverine : chaque recherche prend des appels du quota Deezer. Un Deezer sans réponse arrête tout ; le reste repart plus tard (au plus MaxRetries fois,
    // une relance en attente par titre), sinon à la lecture suivante (piège 16).
    public static void Configure(Wolverine.Runtime.Handlers.HandlerChain chain) => chain.OnAnyException().MoveToErrorQueue();

    /// <summary>
    /// Un lot, puis le reste en file : un message qui enchaînerait tous les lots serait coupé par Wolverine au bout de 60 s, et la recherche d'une longue playlist s'arrêterait
    /// là. Le reste ne contient jamais un titre déjà traité : chaque message en a donc moins que le précédent, la suite finit toujours.
    /// </summary>
    // Pas de transaction Wolverine : les recherches appellent Deezer (plusieurs secondes), chaque remplacement s'enregistre tout de suite par le store.
    [NonTransactional]
    public static async Task<ResolveSubstitutions?> Handle(
        ResolveSubstitutions message, SubstitutionResolver resolver, SubstitutionActivity activity, SubstitutionAttempts attempts, IEnumerable<IPlaylistSearchListener> listeners,
        IOptionsMonitor<SubstitutionOptions> options, IMessageBus bus, ILogger<ResolveSubstitutions> logger, CancellationToken ct)
    {
        var titles = message.Requests.Select(r => r.OriginalDeezerTrackId).ToHashSet();
        activity.Started(titles, message.DeezerPlaylistId);
        // La relance arrive : ses titres peuvent en redemander une.
        if (message.Retries > 0)
            attempts.ReleaseRetry(titles);
        try
        {
            return await RunAsync(message, titles, resolver, activity, attempts, listeners, options.CurrentValue, bus, logger, ct);
        }
        catch (Exception)
        {
            // Le message part en file d'erreurs : plus personne ne cherche ces titres.
            activity.Forget(titles);
            throw;
        }
    }

    private static async Task<ResolveSubstitutions?> RunAsync(
        ResolveSubstitutions message, IReadOnlySet<long> titles, SubstitutionResolver resolver, SubstitutionActivity activity, SubstitutionAttempts attempts,
        IEnumerable<IPlaylistSearchListener> listeners,
        SubstitutionOptions settings, IMessageBus bus, ILogger logger, CancellationToken ct)
    {
        var result = await resolver.ResolveAsync(message.Requests, message.Origin, settings.EffectiveMaxPerBackgroundRun, SubstitutionResolver.MaxRunDuration, ct);
        var rest = result.Rest.Select(r => r.OriginalDeezerTrackId).ToHashSet();
        activity.Settled(titles.Except(rest));
        IReadOnlyList<SearchedTitle> searched = [.. message.Searched ?? [], .. result.Searched];
        if (result.Unavailable || result.Left == 0)
        {
            activity.Abandoned(rest);
            if (message.DeezerPlaylistId is { } playlistId)
            {
                foreach (var listener in listeners)
                    await NotifyAsync(listener, playlistId, searched, logger, ct);
            }

            // Deezer en panne ou au quota : le reste repart plus tard (ce qui vient d'être dit au journal n'est pas répété).
            if (result.Unavailable && message.Retries < MaxRetries
                && result.Rest.Where(r => attempts.TryClaimRetry(r.OriginalDeezerTrackId, RetryDelay * 2)).ToList() is { Count: > 0 } toRetry)
                await bus.ScheduleAsync(message with { Requests = toRetry, Searched = null, Retries = message.Retries + 1 }, RetryDelay);

            return null;
        }

        if (settings.EffectiveBatchPauseSeconds > 0)
            await Task.Delay(TimeSpan.FromSeconds(settings.EffectiveBatchPauseSeconds), ct);
        return message with { Requests = result.Rest, Searched = searched, Retries = 0 };
    }

    /// <summary>La recherche est finie et enregistrée : un abonné qui échoue ne la fait pas passer pour ratée.</summary>
    private static async Task NotifyAsync(
        IPlaylistSearchListener listener, long playlistId, IReadOnlyList<SearchedTitle> searched, ILogger logger, CancellationToken ct)
    {
        try
        {
            await listener.SearchEndedAsync(playlistId, searched, ct);
        }
        catch (Exception exception) when (!ct.IsCancellationRequested)
        {
            CatalogueLog.SearchListenerFailed(logger, exception);
        }
    }
}

/// <summary>Le contrat <see cref="ITrackSubstitutions"/> : lecture de la table, mise en file de la recherche, refus d'un couple.</summary>
public sealed class TrackSubstitutions(
    ISubstitutionStore store, TimeProvider time, IMessageBus bus, SubstitutionAttempts attempts, SubstitutionActivity activity, SubstitutionResolver resolver,
    IOptionsMonitor<SubstitutionOptions> options, ILogger<TrackSubstitutions> logger)
    : ITrackSubstitutions
{
    public async Task<IReadOnlyDictionary<long, SubstitutionInfo>> ApplyAsync(IReadOnlyCollection<long> originalDeezerTrackIds, CancellationToken ct)
    {
        var found = await ReadAsync(originalDeezerTrackIds, ct);
        if (found.Count > 0)
            await store.TouchReadAsync([.. found.Keys], time.GetUtcNow(), ct);
        return found;
    }

    public Task<IReadOnlyDictionary<long, SubstitutionInfo>> PeekAsync(IReadOnlyCollection<long> originalDeezerTrackIds, CancellationToken ct) => ReadAsync(originalDeezerTrackIds, ct);

    public async Task<IReadOnlyList<RejectedSubstitution>> PeekRejectedAsync(IReadOnlyCollection<long> originalDeezerTrackIds, CancellationToken ct)
    {
        if (originalDeezerTrackIds.Count == 0)
            return [];

        var rows = await store.FindRejectedAsync([.. originalDeezerTrackIds.Distinct()], ct);
        return [.. rows.Select(r => new RejectedSubstitution(r.OriginalDeezerTrackId, r.ReplacementDeezerTrackId, r.OriginalArtist, r.OriginalTitle))];
    }

    private async Task<IReadOnlyDictionary<long, SubstitutionInfo>> ReadAsync(IReadOnlyCollection<long> originalDeezerTrackIds, CancellationToken ct)
    {
        if (originalDeezerTrackIds.Count == 0)
            return new Dictionary<long, SubstitutionInfo>();

        var rows = await store.FindActiveAsync([.. originalDeezerTrackIds.Distinct()], ct);
        return rows.ToDictionary(
            r => r.OriginalDeezerTrackId,
            r => new SubstitutionInfo(r.OriginalDeezerTrackId, r.ReplacementDeezerTrackId, r.Kind, r.ReplacementArtist, r.ReplacementTitle, r.ReplacementAlbumId, r.ReplacementDurationSeconds));
    }

    public async Task<IReadOnlyList<SubstitutionRequest>> QueueAsync(
        IReadOnlyCollection<SubstitutionRequest> requests, SubstitutionOrigin origin, CancellationToken ct, long? deezerPlaylistId = null)
    {
        if (requests.Count == 0)
            return [];

        var distinct = requests.GroupBy(r => r.OriginalDeezerTrackId).Select(g => g.First()).ToList();
        var left = await resolver.LeftAsync([.. distinct.Select(r => r.OriginalDeezerTrackId)], ct);
        var todo = distinct.Where(r => left.Contains(r.OriginalDeezerTrackId)).ToList();
        if (todo.Count == 0)
            return [];

        CatalogueLog.SubstitutionsQueued(logger, todo.Count, origin.ToString());
        // Noté avant l'envoi : la file peut traiter le message avant que cet appel ne rende la main.
        activity.Queued(left, deezerPlaylistId);
        await bus.SendAsync(new ResolveSubstitutions(todo, origin, deezerPlaylistId));
        return todo;
    }

    public async Task<SubstitutionSearch> PeekSearchAsync(IReadOnlyCollection<long> originalDeezerTrackIds, CancellationToken ct)
    {
        var ids = originalDeezerTrackIds.Distinct().ToList();
        if (ids.Count == 0)
            return new SubstitutionSearch(0, 0, 0, SubstitutionSearchState.Done, null);

        // L'état d'abord, la base ensuite, les remplacés en dernier : un titre est enregistré avant de quitter la file, donc une recherche qui finit pendant cette lecture se lit
        // « en cours » ou « finie », jamais « à l'arrêt », et son titre jamais « sans solution ».
        var (state, since) = activity.StateOf(ids);
        var searchable = await resolver.LeftAsync(ids, ct);
        var active = await store.FindActiveAsync(ids, ct);
        var left = searchable.Except(active.Select(a => a.OriginalDeezerTrackId)).Count();
        var withoutVersion = ids.Count - active.Count - left;
        if (left > 0)
            return new SubstitutionSearch(active.Count, withoutVersion, left, state, since);

        var last = active.Select(a => (DateTimeOffset?)a.CreatedAt).Concat(ids.Select(attempts.NoneAt)).Max();
        return new SubstitutionSearch(active.Count, withoutVersion, 0, SubstitutionSearchState.Done, last);
    }

    public SubstitutionsInProgress InProgress() => activity.InProgress();

    public void ForgetFailures(IEnumerable<long> originalDeezerTrackIds) => attempts.Forget(originalDeezerTrackIds);

    public IReadOnlyDictionary<long, bool> PeekFailures(IEnumerable<long> originalDeezerTrackIds) =>
        originalDeezerTrackIds.Distinct().Select(id => (Id: id, Refused: attempts.RefusedOf(id))).Where(f => f.Refused is not null).ToDictionary(f => f.Id, f => f.Refused!.Value);

    public async Task<SubstitutionProgress> ResolveNowAsync(IReadOnlyCollection<SubstitutionRequest> requests, SubstitutionOrigin origin, CancellationToken ct)
    {
        if (requests.Count == 0)
            return new SubstitutionProgress(0, false);
        var result = await resolver.ResolveAsync([.. requests], origin, options.CurrentValue.EffectiveMaxInlinePerRead, SubstitutionResolver.MaxInlineDuration, ct);
        return new SubstitutionProgress(result.Left, result.Unavailable);
    }

    public Task<bool> RejectAsync(long originalDeezerTrackId, CancellationToken ct) => store.RejectAsync(originalDeezerTrackId, time.GetUtcNow(), ct);
}
