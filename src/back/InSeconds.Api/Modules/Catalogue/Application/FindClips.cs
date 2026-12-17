using Hangfire;
using InSeconds.Api.Infrastructure.Jobs;
using InSeconds.Api.Modules.Catalogue.Domain;
using InSeconds.YouTube;
using Microsoft.Extensions.Options;
using Wolverine;
using Wolverine.ErrorHandling;
using Wolverine.Attributes;
using InSeconds.Api.Infrastructure.Settings;

namespace InSeconds.Api.Modules.Catalogue.Application;

// La recherche des clips YouTube des candidats du sas : une tâche quotidienne (6 h 30 UTC) et, dès qu'un candidat est lu, un message par lot. Chaque
// cible coûte une recherche (100 unités du quota quotidien), puis un seul videos.list par groupe de 10 cibles, enregistré tout de suite. Piège 56 : seul l'identifiant de la vidéo est
// gardé en base ; jamais l'artiste, le titre, la clé ni une adresse dans un journal (piège 36).

/// <summary>Réglages de la recherche des clips, relus à chaud (<c>Catalogue:Youtube:*</c>).</summary>
public sealed class ClipSearchOptions
{
    public const string Section = "Catalogue:Youtube";

    public const int DefaultMaxSearchesPerRun = 100;
    public const int DefaultCheckIntervalDays = 7;

    /// <summary>Interrupteur général : fermé, aucune requête ne part vers YouTube (recherche, revérification).</summary>
    [HotSetting(Group = "clips")]
    public bool Enabled { get; set; }

    /// <summary>Interrupteur de la recherche automatique (tâche de 6 h 30 UTC et recherche à la lecture d'un candidat) ; le bouton de Sources l'ignore.</summary>
    [HotSetting(Group = "clips")]
    public bool FindClipsEnabled { get; set; }

    /// <summary>Recherches au plus par passage (garde-fou : le vrai plafond est celui du quota, qu'YouTube ne dit pas).</summary>
    [HotSetting(Group = "clips", Min = 1, Max = 1000, Effective = nameof(EffectiveMaxSearchesPerRun))]
    public int MaxSearchesPerRun { get; set; } = DefaultMaxSearchesPerRun;

    /// <summary>Âge (en jours) à partir duquel un clip noté est revérifié chez YouTube.</summary>
    [HotSetting(Group = "clips", Min = 1, Max = MaxCheckIntervalDays, Effective = nameof(EffectiveCheckIntervalDays))]
    public int CheckIntervalDays { get; set; } = DefaultCheckIntervalDays;

    public int EffectiveMaxSearchesPerRun => MaxSearchesPerRun > 0 ? MaxSearchesPerRun : DefaultMaxSearchesPerRun;

    /// <summary>
    /// Un intervalle de 1 à <see cref="MaxCheckIntervalDays"/> jours : une valeur hors limites (jamais au démarrage, qui la refuse) retombe sur 7 jours. La tâche
    /// passe chaque nuit : un clip est relu au premier passage après l'intervalle, soit au pire intervalle + 1 jour, et la promesse est de 30 jours.
    /// </summary>
    public int EffectiveCheckIntervalDays => IsValidCheckIntervalDays(CheckIntervalDays) ? CheckIntervalDays : DefaultCheckIntervalDays;

    /// <summary>30 jours de promesse, moins un jour de cadence de la tâche, moins un jour de marge.</summary>
    public const int MaxCheckIntervalDays = 28;

    public static bool IsValidCheckIntervalDays(int days) => days is >= 1 and <= MaxCheckIntervalDays;
}

/// <summary>
/// La porte du quota de recherche : YouTube ne dit pas le quota restant, on s'arrête sur sa réponse « quota épuisé » et la porte reste fermée
/// jusqu'au prochain minuit heure du Pacifique (la remise à zéro du quota, été comme hiver). Singleton, en mémoire : un redémarrage la rouvre et
/// remet le compteur à zéro.
/// </summary>
public sealed class SearchQuotaGate(TimeProvider time)
{
    // L'image de l'API est Debian (tzdata présent). Sans base de fuseaux, repli sur UTC-8 toute l'année : la remise à zéro est alors
    // retardée d'une heure l'été, jamais avancée (la porte ne rouvre jamais trop tôt).
    private static readonly TimeZoneInfo Pacific = FindPacific();

    private readonly object _lock = new();
    private DateOnly _day;
    private bool _started;
    private int _searches;
    private bool _exhausted;

    // Un passage de recherche à la fois dans le processus (la tâche, le bouton de Sources et les messages de lecture) : deux passages chercheraient
    // les mêmes candidats et dépenseraient deux fois le quota. Porté par ce singleton : un verrou par hôte, jamais partagé entre deux hôtes de test.
    private readonly SemaphoreSlim _onePass = new(1, 1);

    /// <summary>Attend son tour de passage ; le jeton rendu libère le tour.</summary>
    public async Task<IDisposable> EnterPassAsync(CancellationToken ct)
    {
        await _onePass.WaitAsync(ct);
        return new PassTurn(_onePass);
    }

    private sealed class PassTurn(SemaphoreSlim semaphore) : IDisposable
    {
        private int _released;

        public void Dispose()
        {
            if (Interlocked.Exchange(ref _released, 1) == 0)
                semaphore.Release();
        }
    }

    /// <summary>Vrai jusqu'au prochain minuit heure du Pacifique après <see cref="MarkExhausted"/>.</summary>
    public bool IsExhausted
    {
        get
        {
            lock (_lock)
            {
                Roll();
                return _exhausted;
            }
        }
    }

    /// <summary>Quand la porte rouvre (le prochain minuit heure du Pacifique, en UTC) ; <c>null</c> quand elle est ouverte.</summary>
    public DateTimeOffset? ResumesAt
    {
        get
        {
            lock (_lock)
            {
                Roll();
                if (!_exhausted)
                    return null;
                var midnight = _day.AddDays(1).ToDateTime(TimeOnly.MinValue, DateTimeKind.Unspecified);
                return new DateTimeOffset(TimeZoneInfo.ConvertTimeToUtc(midnight, Pacific), TimeSpan.Zero);
            }
        }
    }

    /// <summary>Recherches faites aujourd'hui (jour du Pacifique), remis à zéro à son minuit et au redémarrage.</summary>
    public int SearchesToday
    {
        get
        {
            lock (_lock)
            {
                Roll();
                return _searches;
            }
        }
    }

    public void RecordSearch()
    {
        lock (_lock)
        {
            Roll();
            _searches++;
        }
    }

    /// <summary>Remet le compteur et la porte à zéro (remise à zéro de l'hôte de test E2E) ; ne touche pas au tour de passage.</summary>
    public void Reset()
    {
        lock (_lock)
        {
            _started = false;
            _searches = 0;
            _exhausted = false;
        }
    }

    public void MarkExhausted()
    {
        lock (_lock)
        {
            Roll();
            _exhausted = true;
        }
    }

    // On compare la date du Pacifique, jamais un intervalle de 24 h : les nuits de changement d'heure ne sautent ni ne répètent un jour.
    private void Roll()
    {
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(time.GetUtcNow(), Pacific).Date);
        if (_started && today == _day)
            return;
        _started = true;
        _day = today;
        _searches = 0;
        _exhausted = false;
    }

    private static TimeZoneInfo FindPacific()
    {
        try
        {
            return TimeZoneInfo.FindSystemTimeZoneById("America/Los_Angeles");
        }
        catch (Exception e) when (e is TimeZoneNotFoundException or InvalidTimeZoneException)
        {
            return TimeZoneInfo.CreateCustomTimeZone("Pacific-fixed", TimeSpan.FromHours(-8), "Pacific-fixed", "Pacific-fixed");
        }
    }
}

/// <summary>Cherche le clip de ces candidats (la lecture d'un candidat vient de finir : ils sont lus, sans clip noté).</summary>
public sealed record LookupCandidateVideos(IReadOnlyList<int> CandidateIds);

/// <summary>
/// Lance un passage de recherche des clips (tâche <c>catalogue-youtube-clips</c>, bouton de Sources). <paramref name="Manual"/> :
/// le bouton de Sources ignore <c>FindClipsEnabled</c> (la tâche et la recherche à la lecture le respectent) ; tous exigent <c>Enabled</c> et une clé.
/// </summary>
public sealed record FindClips(bool Manual = false);

/// <summary>
/// Le même passage que <see cref="FindClips"/>, lancé en arrière-plan par le bouton de Sources : un message distinct dont le handler ne rend rien (le compte
/// rendu de <see cref="FindClips"/> serait publié comme un message sans route).
/// </summary>
public sealed record FindClipsInBackground(bool Manual);

/// <summary>Compte rendu d'un passage, lu par <c>/jobs</c>.</summary>
/// <param name="Enabled">Faux : interrupteur fermé ou clé absente, rien n'a été cherché.</param>
/// <param name="Searched">Recherches envoyées à YouTube, celles restées sans réponse exploitable (<paramref name="Skipped"/>) comprises.</param>
/// <param name="Found">Clips trouvés sans ambiguïté.</param>
/// <param name="Ambiguous">Clips ambigus (le premier est gardé, l'admin tranche).</param>
/// <param name="Missing">Aucun clip trouvé (retenté plus tard, dans la limite des essais).</param>
/// <param name="QuotaExhausted">Vrai : YouTube a répondu « quota épuisé » (ou la porte l'était déjà).</param>
/// <param name="Skipped">Recherches sans réponse exploitable (refus, panne, demande de ralentir) : rien n'a changé pour ces candidats.</param>
public sealed record FindClipsReport(bool Enabled, int Searched, int Found, int Ambiguous, int Missing, bool QuotaExhausted, int Skipped = 0)
{
    public static FindClipsReport Disabled => new(false, 0, 0, 0, 0, false);

    /// <summary>Un dictionnaire plutôt que le record : Hangfire n'écrit pas les propriétés à zéro.</summary>
    public Dictionary<string, int> ToReport() => new()
    {
        ["enabled"] = Enabled ? 1 : 0,
        ["searched"] = Searched,
        ["found"] = Found,
        ["ambiguous"] = Ambiguous,
        ["missing"] = Missing,
        ["quotaExhausted"] = QuotaExhausted ? 1 : 0,
        ["skipped"] = Skipped,
    };
}

/// <summary>La recherche des clips : les gardes (interrupteurs, clé, porte du quota), les recherches, un seul <c>videos.list</c>, puis l'enregistrement.</summary>
public sealed class ClipFinder(
    ICandidateStore candidates, IVideoSearch search, IVideoDetailsSource details, VideoDetailsCache cache, SearchQuotaGate gate,
    IOptionsMonitor<ClipSearchOptions> options, TimeProvider time, ILogger<ClipFinder> logger)
{
    /// <summary>Recherches de suite sans réponse exploitable après lesquelles le passage s'arrête (une clé refusée ou une panne ne se corrige pas dans le passage).</summary>
    public const int MaxConsecutiveUnavailable = 3;

    /// <summary>Cibles cherchées avant de lire et d'enregistrer : le lot de la spec (un videos.list par lot) est ce groupe, pour borner la perte sur un quota épuisé.</summary>
    public const int SearchGroupSize = 10;

    /// <summary>Tous les candidats à traiter : sans clip noté, puis les introuvables à retenter (au plus <c>MaxSearchesPerRun</c>).</summary>
    public Task<FindClipsReport> RunAsync(bool manual, CancellationToken ct) =>
        RunAsync(manual, limit => candidates.ListClipTargetsAsync(limit, time.GetUtcNow(), ct), ct);

    /// <summary>Ces candidats seulement (ceux sans clip ni état), à la demande : la recherche automatique respecte <c>FindClipsEnabled</c>.</summary>
    public Task<FindClipsReport> RunForAsync(IReadOnlyCollection<int> candidateIds, CancellationToken ct) =>
        RunAsync(false, _ => candidates.FindClipTargetsAsync(candidateIds, ct), ct);

    private async Task<FindClipsReport> RunAsync(bool manual, Func<int, Task<IReadOnlyList<ClipTarget>>> loadTargets, CancellationToken ct)
    {
        // Les gardes avant d'attendre (un message aux interrupteurs fermés n'attend pas un passage en cours), puis de nouveau une fois son tour venu.
        if (Guard(manual) is { } early)
            return early;

        using var turn = await gate.EnterPassAsync(ct);
        if (Guard(manual) is { } late)
            return late;

        return await RunLockedAsync(options.CurrentValue, loadTargets, ct);
    }

    /// <summary>Un rapport quand le passage ne doit pas partir (interrupteur, clé, porte du quota), sinon <c>null</c>.</summary>
    private FindClipsReport? Guard(bool manual)
    {
        var settings = options.CurrentValue;
        if (!settings.Enabled || (!manual && !settings.FindClipsEnabled) || !details.IsConfigured)
        {
            // Interrupteur de la recherche automatique fermé (le défaut) : chaque candidat lu envoie un message, le journal reste au niveau Debug.
            var reason = settings.Enabled ? (details.IsConfigured ? "switch_closed" : "no_key") : "disabled";
            CatalogueLog.FindClipsSkipped(logger, reason == "no_key" ? LogLevel.Information : LogLevel.Debug, reason);
            return FindClipsReport.Disabled;
        }

        if (gate.IsExhausted)
        {
            CatalogueLog.FindClipsSkipped(logger, LogLevel.Information, "quota_exhausted");
            return FindClipsReport.Disabled with { Enabled = true, QuotaExhausted = true };
        }

        return null;
    }

    private async Task<FindClipsReport> RunLockedAsync(ClipSearchOptions settings, Func<int, Task<IReadOnlyList<ClipTarget>>> loadTargets, CancellationToken ct)
    {
        var limit = settings.EffectiveMaxSearchesPerRun;
        var targets = await loadTargets(limit);
        var group = new List<(ClipTarget Target, IReadOnlyList<string> VideoIds)>();
        var tally = new Tally();
        int searched = 0, skipped = 0, inGroup = 0, unavailableRun = 0;
        var quota = false;
        foreach (var target in targets)
        {
            if (gate.IsExhausted)
            {
                quota = true;
                break;
            }

            if (searched >= limit)
                break;

            var lookup = await search.SearchAsync($"{target.Artist} {target.Title}", ct);
            gate.RecordSearch();
            searched++;
            inGroup++;
            var searchQuota = false;
            var stopSearching = false;
            if (lookup is VideoSearchLookup.Found f)
            {
                unavailableRun = 0;
                group.Add((target, f.VideoIds));
            }
            else if (lookup is VideoSearchLookup.QuotaExceeded)
            {
                gate.MarkExhausted();
                quota = true;
                searchQuota = true;
            }
            else
            {
                // Pas de réponse : rien ne change pour ce candidat, aucun essai n'est compté (piège 16). YouTube qui demande de ralentir arrête le
                // passage tout de suite (sans fermer la porte : ce n'est pas le quota du jour) ; un refus ou une panne, après trois de suite
                // (une clé refusée ou une API coupée ne se corrige pas en cours de passage, un accroc isolé oui).
                skipped++;
                unavailableRun++;
                stopSearching = lookup is VideoSearchLookup.RateLimited || unavailableRun >= MaxConsecutiveUnavailable;
            }

            // Un groupe plein, ou la recherche qui vient d'épuiser le quota : on lit et on enregistre ce qu'on a (un autre seau de quota est possible).
            if (searchQuota || stopSearching || inGroup >= SearchGroupSize)
            {
                var stop = !await FlushGroupAsync(group, tally, ct);
                group.Clear();
                inGroup = 0;
                if (stop || searchQuota || stopSearching)
                    break;
            }
        }

        if (group.Count > 0)
            await FlushGroupAsync(group, tally, ct);

        // Un videos.list sans quota ferme aussi la porte : le compte rendu le dit.
        quota |= gate.IsExhausted;
        CatalogueLog.FindClipsRun(logger, searched, tally.Found, tally.Ambiguous, tally.Missing, skipped, quota);
        return new FindClipsReport(true, searched, tally.Found, tally.Ambiguous, tally.Missing, quota, skipped);
    }

    private sealed class Tally
    {
        public int Found;
        public int Ambiguous;
        public int Missing;
    }

    /// <summary>
    /// Un seul videos.list pour ce groupe, puis le choix et l'enregistrement : un quota épuisé en plein passage ne perd que le groupe en cours (les
    /// groupes déjà enregistrés le restent). Rend faux quand le passage doit s'arrêter (quota épuisé) ; une panne ne fait qu'abandonner le groupe.
    /// </summary>
    private async Task<bool> FlushGroupAsync(List<(ClipTarget Target, IReadOnlyList<string> VideoIds)> group, Tally tally, CancellationToken ct)
    {
        if (group.Count == 0)
            return true;

        var videos = await ReadVideosAsync(group.SelectMany(t => t.VideoIds).Distinct().ToList(), ct);
        if (videos is null)
            return !gate.IsExhausted;

        var results = new List<ClipResult>();
        foreach (var (target, videoIds) in group)
        {
            var own = videoIds.Where(videos.ContainsKey).Select(id => videos[id]).ToList();
            var match = VideoMatcher.Choose(target, own);
            results.Add(new ClipResult(target.CandidateId, match.State, match.VideoId));
            switch (match.State)
            {
                case ClipState.Found:
                    tally.Found++;
                    break;
                case ClipState.Ambiguous:
                    tally.Ambiguous++;
                    break;
                default:
                    tally.Missing++;
                    break;
            }
        }

        await candidates.SaveClipResultsAsync(results, time.GetUtcNow(), ct);
        return true;
    }

    // Un seul videos.list pour tout le groupe, par le cache (RefreshAsync : les détails y restent pour la revérification et l'écran). Rien d'enregistré
    // sur un quota épuisé ou une panne : les candidats restent à chercher.
    private async Task<Dictionary<string, VideoDetails>?> ReadVideosAsync(IReadOnlyCollection<string> ids, CancellationToken ct)
    {
        if (ids.Count == 0)
            return [];

        var read = await cache.RefreshAsync(ids, ct);
        if (read.QuotaExceeded)
            gate.MarkExhausted();
        if (read.QuotaExceeded || read.Unavailable)
            return null;

        return read.Videos.ToDictionary(v => v.Key, v => v.Value.Details);
    }
}

public static class FindClipsInBackgroundHandler
{
    // Comme FindClipsHandler : aucun rejeu automatique (chaque recherche coûte 100 unités de quota).
    public static void Configure(Wolverine.Runtime.Handlers.HandlerChain chain) => chain.OnAnyException().MoveToErrorQueue();

    [NonTransactional]
    public static async Task Handle(FindClipsInBackground command, ClipFinder finder, CancellationToken ct) => await finder.RunAsync(command.Manual, ct);
}

public static class FindClipsHandler
{
    // Aucune nouvelle tentative automatique : chaque recherche coûte 100 unités de quota, un rejeu après un échec (enregistrement, base) les dépenserait
    // de nouveau. Le message échoué va à la file des échecs ; la tâche suivante reprend les candidats restés sans clip.
    public static void Configure(Wolverine.Runtime.Handlers.HandlerChain chain) => chain.OnAnyException().MoveToErrorQueue();

    // Pas de transaction Wolverine : les recherches appellent YouTube (plusieurs secondes), et chaque résultat s'enregistre tout de suite par le store.
    [NonTransactional]
    public static Task<FindClipsReport> Handle(FindClips command, ClipFinder finder, CancellationToken ct) => finder.RunAsync(command.Manual, ct);

    [NonTransactional]
    public static async Task Handle(LookupCandidateVideos message, ClipFinder finder, CancellationToken ct) =>
        await finder.RunForAsync(message.CandidateIds, ct);
}

/// <summary>
/// La recherche de clips de <see cref="YoutubeClipsJob"/>. Elle respecte <c>FindClipsEnabled</c> (le bouton de Sources, lui, l'ignore). Interrupteur fermé
/// ou clé absente : rapport <c>enabled: 0</c>, sans échec.
/// </summary>
public sealed class FindClipsRunner(IMessageBus bus)
{
    public async Task<Dictionary<string, int>> RunAsync(CancellationToken cancellationToken)
    {
        var result = await bus.InvokeAsync<FindClipsReport>(new FindClips(), cancellationToken);
        return result.ToReport();
    }
}
