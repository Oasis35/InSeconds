using InSeconds.Api.Modules.Catalogue.Contracts;

namespace InSeconds.Api.Modules.Catalogue.Application;

/// <summary>
/// La mémoire (en processus, bornée) de la recherche des versions jouables : quels titres attendent leur tour dans la file, quand un titre a été traité pour la dernière fois, et
/// lesquels ont été laissés là parce que Deezer ne répondait pas. Seulement de quoi dire « en cours » ou « bloquée » à l'admin : la recherche elle-même n'en dépend jamais.
/// Un redémarrage l'oublie ; la file, durable, reprend et la remplit de nouveau message par message. Des identifiants Deezer, aucun joueur.
/// </summary>
public sealed class SubstitutionActivity(TimeProvider time)
{
    /// <summary>Sans aucun titre traité depuis ce délai, la file n'avance plus : une recherche dure 45 s au pire et la pause entre deux lots 5 s au plus (<see cref="SubstitutionOptions.MaxBatchPauseSeconds"/>).</summary>
    public static readonly TimeSpan StalledAfter = TimeSpan.FromMinutes(2);

    /// <summary>Au-delà, tout est oublié (une borne dure, jamais une fuite).</summary>
    public const int MaxEntries = 20_000;

    private readonly Lock _gate = new();
    private readonly Dictionary<long, DateTimeOffset> _waiting = [];
    private readonly Dictionary<long, DateTimeOffset> _abandoned = [];
    private readonly Dictionary<long, IReadOnlyCollection<long>> _playlists = [];
    private DateTimeOffset _movedAt;

    /// <summary>Ces titres (ceux de cette playlist Deezer, si elle est connue) sont dans la file.</summary>
    public void Queued(IReadOnlyCollection<long> titles, long? deezerPlaylistId)
    {
        lock (_gate)
        {
            var now = time.GetUtcNow();
            // Une file arrêtée depuis trop longtemps ne finira pas ses titres : ce qui y attendait est oublié, la nouvelle demande repart de zéro.
            if (_waiting.Count == 0 || IsStalled(now) || _waiting.Count + _abandoned.Count + titles.Count > MaxEntries)
            {
                _waiting.Clear();
                _playlists.Clear();
                _movedAt = now;
            }

            if (_abandoned.Count + titles.Count > MaxEntries)
                _abandoned.Clear();
            foreach (var id in titles)
            {
                _waiting.TryAdd(id, now);
                _abandoned.Remove(id);
            }

            if (deezerPlaylistId is { } playlistId)
                _playlists[playlistId] = titles;
        }
    }

    /// <summary>Un message de la file commence : ses titres attendent leur tour (un redémarrage les avait oubliés), et la file avance.</summary>
    public void Started(IReadOnlyCollection<long> titles, long? deezerPlaylistId)
    {
        Queued(titles, deezerPlaylistId);
        lock (_gate)
            _movedAt = time.GetUtcNow();
    }

    /// <summary>Ces titres sont traités (une version trouvée, aucune, ou plus rien à chercher).</summary>
    public void Settled(IEnumerable<long> titles)
    {
        lock (_gate)
        {
            foreach (var id in titles)
            {
                _waiting.Remove(id);
                _abandoned.Remove(id);
            }

            _movedAt = time.GetUtcNow();
        }
    }

    /// <summary>Deezer n'a pas répondu : ces titres quittent la file sans avoir été cherchés.</summary>
    public void Abandoned(IEnumerable<long> titles)
    {
        lock (_gate)
        {
            var now = time.GetUtcNow();
            foreach (var id in titles)
            {
                _waiting.Remove(id);
                _abandoned[id] = now;
            }

            _movedAt = now;
        }
    }

    /// <summary>Le message de ces titres a échoué (base en panne, délai) : plus rien ne les cherche, et la file qui avance pour d'autres ne doit pas les dire « en cours ».</summary>
    public void Forget(IEnumerable<long> titles)
    {
        lock (_gate)
        {
            foreach (var id in titles)
                _waiting.Remove(id);
        }
    }

    /// <summary>L'état de la recherche d'une liste de titres dont au moins un reste à chercher, et depuis quand.</summary>
    public (SubstitutionSearchState State, DateTimeOffset? Since) StateOf(IReadOnlyCollection<long> titles)
    {
        lock (_gate)
        {
            var waiting = Known(_waiting, titles);
            if (waiting.Count > 0)
                return IsStalled(time.GetUtcNow()) ? (SubstitutionSearchState.Stalled, _movedAt) : (SubstitutionSearchState.Running, waiting.Min());
            var abandoned = Known(_abandoned, titles);
            return abandoned.Count > 0 ? (SubstitutionSearchState.Unavailable, abandoned.Max()) : (SubstitutionSearchState.Idle, null);
        }
    }

    /// <summary>Ce que la file cherche en ce moment ; rien quand elle n'avance plus.</summary>
    public SubstitutionsInProgress InProgress()
    {
        lock (_gate)
        {
            return IsStalled(time.GetUtcNow())
                ? SubstitutionsInProgress.None
                : new SubstitutionsInProgress(_waiting.Keys.ToHashSet(), _playlists.Where(p => p.Value.Any(_waiting.ContainsKey)).Select(p => p.Key).ToHashSet());
        }
    }

    private bool IsStalled(DateTimeOffset now) => now - _movedAt >= StalledAfter;

    private static List<DateTimeOffset> Known(Dictionary<long, DateTimeOffset> notes, IReadOnlyCollection<long> titles)
    {
        List<DateTimeOffset> found = [];
        foreach (var id in titles)
            if (notes.TryGetValue(id, out var at))
                found.Add(at);
        return found;
    }
}
