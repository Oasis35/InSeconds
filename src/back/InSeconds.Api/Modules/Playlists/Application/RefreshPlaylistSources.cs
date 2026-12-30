using System.Globalization;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Domain;
using Wolverine.Attributes;

namespace InSeconds.Api.Modules.Playlists.Application;

/// <summary>
/// Vérifier en arrière-plan une playlist Deezer déjà utilisée : sa taille annoncée et son accessibilité, par un seul appel (<c>GET /playlist/{id}</c>), hors
/// cache. Mis en file par l'ouverture de « Tes playlists » (<see cref="MyPlaylistsEndpoint"/>), un à la fois dans toute l'API (file locale <c>Sequential</c>) et
/// espacés de <see cref="PlaylistsRules.RefreshSpacing"/> : le quota de Deezer est partagé.
/// </summary>
/// <param name="OriginReference">L'origine gardée par le défi (le lien Spotify canonique) pour une playlist convertie depuis un autre service ; <c>null</c> pour une playlist Deezer.</param>
/// <param name="Warm">Réchauffer aussi le cache de la playlist si elle n'en a plus de valide (les plus récemment jouées, à l'ouverture ; le nouveau tirage), même si rien n'a changé : le « Jouer » qui suit ne l'attend pas. Une playlist **qui a changé** est toujours relue, réchauffée ou non.</param>
public sealed record RefreshPlaylistSource(long PlaylistId, bool Warm = false, PoolPreviewCheck? Pool = null, string? OriginReference = null, bool Forced = false);

/// <summary>
/// Vérifier les extraits du pool d'une playlist stocké chez nous (faite à la main, ou les morceaux retrouvés d'une playlist Spotify) : <paramref name="TrackIds"/> sont les
/// morceaux déjà réservés (<see cref="IPoolAdditionStore.ClaimPreviewChecksAsync"/>) du créateur <paramref name="CreatorId"/>. Même file que les vérifications Deezer : un appel à la fois.
/// </summary>
public sealed record PoolPreviewCheck(Guid CreatorId, IReadOnlyList<long> TrackIds, SubstitutionOrigin Origin = SubstitutionOrigin.HandMade);

/// <summary>
/// Le nombre de vérifications en attente dans toute l'API (mémoire, perdu au redémarrage sans conséquence : la liste remet en file à sa prochaine ouverture).
/// Plafonné par <see cref="PlaylistsRules.RefreshQueueMax"/> : une pointe d'ouvertures simultanées ne fait jamais de file sans fin.
/// </summary>
public sealed class PlaylistRefreshBacklog
{
    private int _pending;

    public int Pending => Volatile.Read(ref _pending);

    /// <summary>Réserve jusqu'à <paramref name="wanted"/> places sous le plafond <paramref name="max"/> ; rend le nombre obtenu (0 si la file est pleine).</summary>
    public int TryReserve(int wanted, int max)
    {
        while (true)
        {
            var current = Volatile.Read(ref _pending);
            var granted = Math.Clamp(max - current, 0, wanted);
            if (granted == 0 || Interlocked.CompareExchange(ref _pending, current + granted, current) == current)
                return granted;
        }
    }

    /// <summary>Rend des places (une vérification traitée, ou une réservation qu'on n'a pas utilisée).</summary>
    public void Release(int count = 1)
    {
        // Jamais sous zéro : un message rejoué ne rend pas deux fois la même place.
        while (true)
        {
            var current = Volatile.Read(ref _pending);
            if (Interlocked.CompareExchange(ref _pending, Math.Max(0, current - count), current) == current)
                return;
        }
    }
}

/// <summary>Réserve les vérifications à mettre en file : celles des playlists périmées, sous le plafond de la file de toute l'API.</summary>
public static class PlaylistRefreshClaims
{
    /// <summary>
    /// Parmi <paramref name="playlistIds"/>, au plus <paramref name="max"/> playlists dont la dernière vérification date d'avant <see cref="PlaylistsRules.RefreshAfter"/>
    /// et qu'aucune n'attend déjà, les plus anciennes d'abord, réservées d'un coup. Rend leurs identifiants (à mettre en file), vide si les vérifications sont coupées ou la file pleine.
    /// </summary>
    public static async Task<IReadOnlyList<long>> ClaimAsync(
        IReadOnlyCollection<long> playlistIds, int max, IPlaylistSourceStore sources, PlaylistsRules rules, PlaylistRefreshBacklog backlog, TimeProvider time, CancellationToken ct)
    {
        if (playlistIds.Count == 0)
            return [];
        var granted = backlog.TryReserve(max, rules.RefreshQueueMax);
        if (granted == 0)
            return [];

        List<long> claimed = [];
        var now = time.GetUtcNow();
        try
        {
            claimed.AddRange(await sources.ClaimStaleAsync(playlistIds, now - rules.RefreshAfter, now, granted, ct));
        }
        catch
        {
            // Les places réservées ne doivent pas rester prises si la réservation en base échoue.
            backlog.Release(granted);
            throw;
        }

        backlog.Release(granted - claimed.Count);
        return claimed;
    }
}

public static class RefreshPlaylistSourceHandler
{
    /// <summary>Une source qui n'a pas répondu est reprise après ce délai : ni trop vite (une source en panne ne se martèle pas), ni trop tard.</summary>
    public static readonly TimeSpan UnavailableRetry = TimeSpan.FromMinutes(5);

    /// <summary>L'attente avant la reprise : jamais sous le budget de la source (une page Spotify n'est lue qu'une fois par <c>SpotifyRefreshMinInterval</c>, panne et relecture manquée comprises).</summary>
    private static TimeSpan Wait(RefreshPlaylistSource command, PlaylistsRules rules, TimeSpan wanted) =>
        command.OriginReference is not null && wanted < rules.SpotifyRefreshMinInterval ? rules.SpotifyRefreshMinInterval : wanted;

    /// <summary>Un compteur a bougé : les deux valeurs sont connues et diffèrent (un compteur qui vient d'être compté pour la première fois n'a pas bougé).</summary>
    private static bool Moved(int? before, int? after) => before is not null && after is not null && before != after;

    /// <summary>
    /// Écrit au journal ce que la vérification a changé (la taille, ou le nombre de jouables et de muets) ; une vérification qui ne change rien n'écrit rien.
    /// </summary>
    private static async Task JournalSourceChangeAsync(
        RefreshPlaylistSource command, PlaylistSourceInfo? before, bool changed, IPlaylistSourceStore store, IRefreshJournal journal, DateTimeOffset now, CancellationToken ct)
    {
        // Une playlist jamais comptée (première lecture, compteurs absents) n'a pas d'état d'avant : rien à comparer, aucune ligne.
        if (before?.AnnouncedTracks is null)
            return;
        var after = (await store.FindAsync([command.PlaylistId], ct)).GetValueOrDefault(command.PlaylistId);
        if (!(changed || Moved(before.PlayableTracks, after?.PlayableTracks) || Moved(before.SilentTracks, after?.SilentTracks)))
            return;
        await journal.RecordAsync(
            new RefreshRunEntry(command.PlaylistId, RefreshScope.Source, now, command.Forced, false, before.AnnouncedTracks, after?.AnnouncedTracks, before.PlayableTracks, after?.PlayableTracks,
                before.SilentTracks, after?.SilentTracks, []), ct);
    }

    /// <summary>« Actualiser » : les muets sans solution d'une playlist Deezer sont cherchés de nouveau, sans attendre les 24 h (la lecture de la liste les met en file).</summary>
    private static async Task SearchSilentAgainAsync(long playlistId, IPlaylistSource source, ITrackSubstitutions substitutions, PlaylistsRules rules, CancellationToken ct)
    {
        if (await source.PeekAsync(playlistId, null, rules.MaxPlaylistTracksRead, ct) is not { Silent: { Count: > 0 } silent })
            return;
        substitutions.ForgetFailures(silent.Select(t => t.DeezerTrackId));
        await source.ReadCachedAsync(playlistId.ToString(CultureInfo.InvariantCulture), rules.MaxPlaylistTracksRead, ct);
    }

    // Pas de transaction Wolverine : l'appel à Deezer et la pause qui suit ne doivent pas retenir une connexion ; les écritures du store partent tout de suite.
    [NonTransactional]
    // Une relecture chez un autre service convertit la liste : son tour dans le quota Deezer et la place d'une autre conversion dépassent le délai d'un message (60 s).
    [MessageTimeout(ConversionInQueue.TimeoutSeconds)]
    public static async Task Handle(
        RefreshPlaylistSource command, IPlaylistSource source, IPlaylistSourceStore store, IPoolAdditionStore pool, IChallengeStore challenges, ITrackSubstitutions substitutions,
        IRefreshJournal journal, PlaylistsRules rules, PlaylistRefreshBacklog backlog, PlaylistsMetrics metrics, TimeProvider time, ILogger<RefreshPlaylistSource> logger, CancellationToken ct)
    {
        try
        {
            if (command.Pool is { } poolCheck)
            {
                await PoolPreviewChecks.CheckAsync(command.PlaylistId, poolCheck, source, pool, challenges, substitutions, journal, command.Forced, metrics, time, ct);
                await Task.Delay(rules.RefreshSpacing, time, ct);
                return;
            }

            var origin = PlaylistKind.Of(PlaylistServices.Of(command.OriginReference));
            var known = (await store.FindAsync([command.PlaylistId], ct)).GetValueOrDefault(command.PlaylistId);
            // Les compteurs jouables et muets d'une playlist jamais comptée sont complétés à cette occasion : « N jouables sur M » doit être vrai pour toutes.
            var needCounts = known?.PlayableTracks is null;
            switch (await source.CheckAsync(command.PlaylistId, command.OriginReference, ct))
            {
                case PlaylistCheck.Found found:
                    // Changée : la taille bouge, ou l'empreinte (un titre remplacé par un autre, à taille égale). Une empreinte inconnue d'un côté ne dit rien.
                    var changed = known is null || known.Gone || known.AnnouncedTracks != found.AnnouncedTracks
                        || (known.Checksum is not null && found.Checksum is not null && known.Checksum != found.Checksum);
                    // « Actualiser » de l'admin remplit aussi un cache vide (la fiche ne lit que lui) ; une vérification ordinaire ne reconvertit pas pour cela, le quota est partagé.
                    var cacheEmpty = command.Forced && await source.PeekAsync(command.PlaylistId, command.OriginReference, rules.MaxPlaylistTracksRead, ct) is null;
                    var needed = changed || needCounts || cacheEmpty;
                    // La liste est relue à côté du jeu et remplace l'ancienne sans la vider : le ▶ qui arrive pendant la lecture tire dans l'ancienne, celui d'après dans la nouvelle.
                    // Inchangée mais réchauffée : seulement si son cache a expiré (le « Jouer » du retour après plusieurs jours n'attend pas Deezer).
                    var refreshed = command.OriginReference is null
                        ? await SourceRefreshes.DeezerAsync(command, needed, changed, source, store, rules, ct)
                        : await SourceRefreshes.ConvertedAsync(command, needed, source, store, rules, ct);
                    if (refreshed || !needed)
                    {
                        // Fraîcheur adaptative : une playlist inchangée est vérifiée de moins en moins souvent ; un changement ou une longue absence la remet à la cadence de départ.
                        var now = time.GetUtcNow();
                        var streak = RefreshCadence.NextStreak(known?.UnchangedStreak ?? 0, changed, now - (known?.CheckedAt ?? DateTimeOffset.UnixEpoch));
                        var wait = Wait(command, rules, RefreshCadence.Interval(streak, rules.RefreshAfter, rules.RefreshMaxInterval));
                        await store.RecordCheckAsync(command.PlaylistId, found.AnnouncedTracks, found.Checksum, now, streak, now + wait, ct);
                        await JournalSourceChangeAsync(command, known, changed, store, journal, now, ct);
                        if (command is { Forced: true, OriginReference: null })
                            await SearchSilentAgainAsync(command.PlaylistId, source, substitutions, rules, ct);
                    }
                    else
                    {
                        // À relire mais pas relue (la source n'a pas répondu à la relecture) : rien n'est enregistré, la vérification revient à la cadence de départ.
                        await store.RecordUnavailableAsync(command.PlaylistId, time.GetUtcNow() + Wait(command, rules, rules.RefreshAfter), ct);
                    }

                    metrics.SourceChecked(origin, needed && !refreshed ? PlaylistsMetrics.Unavailable : changed ? PlaylistsMetrics.Changed : PlaylistsMetrics.Unchanged);
                    PlaylistsLog.SourceChecked(logger, changed);
                    break;
                case PlaylistCheck.NotFound:
                    var goneAt = time.GetUtcNow();
                    await store.RecordCheckAsync(command.PlaylistId, null, null, goneAt, known?.UnchangedStreak ?? 0, goneAt + rules.RefreshMaxInterval, ct);
                    if (known is not { Gone: true })
                        await journal.RecordAsync(new RefreshRunEntry(command.PlaylistId, RefreshScope.Source, goneAt, command.Forced, true, known?.AnnouncedTracks, null, known?.PlayableTracks, null, known?.SilentTracks, null, []), ct);
                    if (command.OriginReference is null)
                        await source.ForgetAsync(command.PlaylistId, rules.MaxPlaylistTracksRead, ct);
                    metrics.SourceChecked(origin, PlaylistsMetrics.Gone);
                    PlaylistsLog.SourceGone(logger);
                    break;
                case PlaylistCheck.Closed:
                    // Son interrupteur est fermé : ni panne ni changement, la vérification reviendra à la cadence de départ.
                    await store.RecordUnavailableAsync(command.PlaylistId, time.GetUtcNow() + Wait(command, rules, rules.RefreshAfter), ct);
                    break;
                default:
                    // La source n'a pas répondu : rien ne s'en conclut, l'état ne change pas (piège 16) ; la vérification reprend après un délai, sans bloquer les autres playlists.
                    await store.RecordUnavailableAsync(command.PlaylistId, time.GetUtcNow() + Wait(command, rules, UnavailableRetry), ct);
                    metrics.SourceChecked(origin, PlaylistsMetrics.Unavailable);
                    PlaylistsLog.SourceUnavailable(logger);
                    break;
            }
        }
        finally
        {
            backlog.Release();
        }

        // La pause entre deux vérifications : la file est séquentielle, la suivante part après elle.
        await Task.Delay(rules.RefreshSpacing, time, ct);
    }
}

/// <summary>Le pool stocké (playlist faite à la main, morceaux retrouvés d'une playlist Spotify) : l'état de l'extrait de chaque morceau réservé, relu chez Deezer.</summary>
public static class PoolPreviewChecks
{
    /// <summary>Un morceau sur lequel Deezer n'a pas répondu revient à la vérification suivante après ce délai, plutôt qu'à la fin de <see cref="RecheckAfter"/>. Valeurs fixes (le rythme des playlists, lui, est réglé par `PlaylistsOptions`).</summary>
    public static readonly TimeSpan RetryAfter = TimeSpan.FromMinutes(10);

    /// <summary>Un extrait n'est revérifié qu'après ce délai : un titre qui devient muet (ou redevient jouable) est repris à la vérification suivante.</summary>
    public static readonly TimeSpan RecheckAfter = TimeSpan.FromHours(6);

    /// <summary>
    /// Réserve la vérification des extraits du pool de chacune de ces playlists (du créateur <paramref name="creatorId"/>) : au plus <paramref name="max"/> playlists
    /// qui ont des morceaux à vérifier, sous le plafond de la file. Rend un message par playlist, à mettre en file.
    /// </summary>
    public static async Task<IReadOnlyList<RefreshPlaylistSource>> ClaimAsync(
        Guid creatorId, IReadOnlyDictionary<long, SubstitutionOrigin> playlists, int max, IPoolAdditionStore pool, PlaylistsRules rules, PlaylistRefreshBacklog backlog, TimeProvider time,
        CancellationToken ct)
    {
        if (playlists.Count == 0)
            return [];
        var now = time.GetUtcNow();
        List<RefreshPlaylistSource> messages = [];
        foreach (var (playlistId, origin) in playlists)
        {
            if (messages.Count >= max || backlog.TryReserve(1, rules.RefreshQueueMax) == 0)
                break;
            IReadOnlyList<long> ids;
            try
            {
                ids = await pool.ClaimPreviewChecksAsync(creatorId, playlistId, now - RecheckAfter, now, ct);
            }
            catch
            {
                backlog.Release();
                throw;
            }

            if (ids.Count == 0)
                backlog.Release();
            else
                messages.Add(new RefreshPlaylistSource(
                    playlistId, Pool: new PoolPreviewCheck(creatorId, ids, origin)));
        }

        return messages;
    }

    /// <summary>
    /// Demande à Deezer l'extrait de chaque morceau réservé (3 à la fois, par la mémoire des adresses : rien n'est gardé, piège 14). Une adresse trouvée : jouable ; ni adresse
    /// ni « pas de réponse » : Deezer a dit qu'il n'a pas d'extrait, le morceau est muet ; pas de réponse : rien ne change (piège 16), il reviendra dans <see cref="RetryAfter"/>.
    /// </summary>
    public static async Task CheckAsync(
        long playlistId, PoolPreviewCheck check, IPlaylistSource source, IPoolAdditionStore pool, IChallengeStore challenges, ITrackSubstitutions substitutions, IRefreshJournal journal,
        bool forced, PlaylistsMetrics metrics, TimeProvider time, CancellationToken ct)
    {
        var previews = await source.GetPreviewUrlsAsync(check.TrackIds, ct);
        var playable = check.TrackIds.Where(previews.Urls.ContainsKey).ToList();
        var unanswered = check.TrackIds.Where(previews.Unavailable.Contains).ToList();
        var silent = check.TrackIds.Except(playable).Except(unanswered).ToList();
        var now = time.GetUtcNow();
        var rows = await pool.ListAsync(check.CreatorId, playlistId, ct);
        await pool.RecordPreviewStatesAsync(check.CreatorId, playlistId, playable, silent, unanswered, now, now - RecheckAfter + RetryAfter, ct);
        await challenges.NoteSilentTracksAsync(check.CreatorId, playlistId, silent, playable, now, ct);
        await JournalPoolChangesAsync(playlistId, rows, playable, silent, forced, journal, now, ct);
        // Les nouveaux muets du pool : une version jouable est cherchée en arrière-plan.
        if (silent.Count > 0)
        {
            await PoolSubstitutions.QueueAsync(
                rows.Where(r => silent.Contains(r.DeezerTrackId)).Select(r => new SubstitutionRequest(r.DeezerTrackId, r.Artist, r.Title)),
                check.Origin, substitutions, ct);
        }

        metrics.PoolPreviews(PlaylistsMetrics.Playable, playable.Count);
        metrics.PoolPreviews(PlaylistsMetrics.Silent, silent.Count);
        metrics.PoolPreviews(PlaylistsMetrics.Unanswered, unanswered.Count);
    }

    /// <summary>Écrit au journal les morceaux du pool dont l'état a changé (devenus muets, redevenus jouables) ; rien si rien n'a changé. Un titre jamais vérifié qui s'avère jouable n'est pas un changement.</summary>
    private static async Task JournalPoolChangesAsync(
        long playlistId, IReadOnlyList<PoolAddition> rows, IReadOnlyCollection<long> playable, IReadOnlyCollection<long> silent, bool forced, IRefreshJournal journal, DateTimeOffset now,
        CancellationToken ct)
    {
        List<RefreshChangeEntry> changes = [];
        foreach (var row in rows)
        {
            if (silent.Contains(row.DeezerTrackId) && row.PreviewState != PreviewState.Silent)
                changes.Add(new RefreshChangeEntry(row.DeezerTrackId, row.Artist, row.Title, RefreshChangeKind.TurnedSilent));
            else if (playable.Contains(row.DeezerTrackId) && row.PreviewState == PreviewState.Silent)
                changes.Add(new RefreshChangeEntry(row.DeezerTrackId, row.Artist, row.Title, RefreshChangeKind.PlayableAgain));
        }

        if (changes.Count == 0)
            return;
        var playableBefore = rows.Count(r => r.PreviewState == PreviewState.Playable);
        var silentBefore = rows.Count(r => r.PreviewState == PreviewState.Silent);
        var turnedSilent = changes.Count(c => c.Kind == RefreshChangeKind.TurnedSilent);
        var again = changes.Count - turnedSilent;
        var silentAfter = silentBefore + turnedSilent - again;
        var playableAfter = rows.Count(r => playable.Contains(r.DeezerTrackId) || (r.PreviewState == PreviewState.Playable && !silent.Contains(r.DeezerTrackId)));
        await journal.RecordAsync(new RefreshRunEntry(playlistId, RefreshScope.Pool, now, forced, false, null, null, playableBefore, playableAfter, silentBefore, silentAfter, changes), ct);
    }

    /// <summary>Après une relecture chez Deezer : le nombre de jouables et de muets que la liste en cache rend (la liste vient d'être remplacée : le cache la sert ; sans rien en cache, c'est une lecture ordinaire de la file).</summary>
    public static async Task RecordCountsAsync(long playlistId, IPlaylistSource source, IPlaylistSourceStore store, PlaylistsRules rules, CancellationToken ct)
    {
        if (await source.ReadCachedAsync(playlistId.ToString(System.Globalization.CultureInfo.InvariantCulture), rules.MaxPlaylistTracksRead, ct)
            is PlaylistReading.Found { Playlist.Silent: { } silent } found)
            await store.RecordCountsAsync(playlistId, found.Playlist.Tracks.Count, silent.Count, ct);
    }
}

/// <summary>La relecture d'une playlist qui en a besoin (changée, compteurs absents, ou cache vide quand l'admin actualise) : une branche par famille de source.</summary>
public static class SourceRefreshes
{
    /// <summary>
    /// Une playlist Deezer : la liste est relue à côté du jeu et remplace l'ancienne sans la vider. Inchangée mais réchauffée : seulement si son cache a expiré. Rend faux quand
    /// Deezer n'a pas répondu : un changement vu mais pas relu n'est pas enregistré, la prochaine vérification le revoit (piège 16).
    /// </summary>
    public static async Task<bool> DeezerAsync(
        RefreshPlaylistSource command, bool needed, bool changed, IPlaylistSource source, IPlaylistSourceStore store, PlaylistsRules rules, CancellationToken ct)
    {
        if (!(needed || command.Warm))
            return true;
        if (!await source.RefreshAsync(command.PlaylistId, rules.MaxPlaylistTracksRead, changed, ct))
            return false;
        await PoolPreviewChecks.RecordCountsAsync(command.PlaylistId, source, store, rules, ct);
        return true;
    }

    /// <summary>
    /// Une playlist convertie depuis un autre service (Spotify) : la liste est relue puis convertie en morceaux Deezer (les recherches de la conversion sont espacées par le
    /// moteur de conversion de Catalogue), seulement quand la page a changé, que les compteurs manquent ou que l'admin actualise une playlist dont rien n'est en cache ; jouables = morceaux retrouvés avec un extrait, muets = ceux que Deezer n'a pas
    /// retrouvés. Une panne de la source ou de Deezer, même sur une partie des recherches, ne change rien (piège 16).
    /// </summary>
    public static async Task<bool> ConvertedAsync(
        RefreshPlaylistSource command, bool needed, IPlaylistSource source, IPlaylistSourceStore store, PlaylistsRules rules, CancellationToken ct)
    {
        if (!needed)
            return true;
        if (await source.ReadQueuedAsync(command.OriginReference!, rules.MaxPlaylistTracksRead, ct) is not PlaylistReading.Found { Playlist: { Partial: false } content })
            return false;
        await store.RecordCountsAsync(command.PlaylistId, content.Tracks.Count, content.LostTracks?.Count ?? 0, ct);
        return true;
    }
}

/// <summary>
/// La recherche des versions jouables d'une playlist Deezer vient de s'arrêter : ses compteurs (ceux de « Tes playlists » et de la liste de l'admin) sont relus sur la liste en
/// cache, sans attendre la vérification suivante, et le journal dit ce que la recherche a donné, titre par titre (la vérification, elle, est passée avant la fin). Rien en cache : les
/// compteurs ne changent pas, et Deezer n'est jamais appelé.
/// </summary>
public sealed class PlaylistCountsAfterSearch(IPlaylistSource source, IPlaylistSourceStore store, IRefreshJournal journal, PlaylistsRules rules, TimeProvider time) : IPlaylistSearchListener
{
    public async Task SearchEndedAsync(long deezerPlaylistId, IReadOnlyList<SearchedTitle> searched, CancellationToken ct)
    {
        var before = (await store.FindAsync([deezerPlaylistId], ct)).GetValueOrDefault(deezerPlaylistId);
        if (before is null)
            return;

        int? playable = before.PlayableTracks, silent = before.SilentTracks;
        if (await source.PeekAsync(deezerPlaylistId, null, rules.MaxPlaylistTracksRead, ct) is { Silent: { } mute } content)
        {
            await store.RecordCountsAsync(deezerPlaylistId, content.Tracks.Count, mute.Count, ct);
            (playable, silent) = (content.Tracks.Count, mute.Count);
        }

        // Des compteurs jamais comptés n'ont pas « bougé » : sans titre cherché, rien à dire.
        var moved = before is { PlayableTracks: not null, SilentTracks: not null } && (before.PlayableTracks != playable || before.SilentTracks != silent);
        if (!moved && searched.Count == 0)
            return;

        await journal.RecordAsync(
            new RefreshRunEntry(deezerPlaylistId, RefreshScope.Source, time.GetUtcNow(), false, false, before.AnnouncedTracks, before.AnnouncedTracks, before.PlayableTracks, playable,
                before.SilentTracks, silent,
                [.. searched.Select(t => new RefreshChangeEntry(t.OriginalDeezerTrackId, Cut(t.Artist), Cut(t.Title), t.Replaced ? RefreshChangeKind.Replaced : RefreshChangeKind.NoVersion, t.ReplacementArtist is { } a ? Cut(a) : null, t.ReplacementTitle is { } title ? Cut(title) : null))]), ct);
    }

    private static string Cut(string text) => text.Length > PoolAddition.TextLength ? text[..PoolAddition.TextLength] : text;
}
