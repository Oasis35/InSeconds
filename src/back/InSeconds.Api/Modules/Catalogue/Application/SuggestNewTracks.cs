using System.Globalization;
using System.Text;
using Hangfire;
using InSeconds.Api.Infrastructure.Jobs;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Catalogue.Domain;
using InSeconds.Deezer;
using Microsoft.Extensions.Options;
using Wolverine;
using Wolverine.Attributes;

namespace InSeconds.Api.Modules.Catalogue.Application;

// Les suggestions du sas « À valider » : une tâche hebdomadaire lit des playlists éditoriales (et le palmarès) de Deezer et dépose dans le sas ceux
// qui ne sont pas déjà connus. Le sas reste la seule porte du pool : rien n'y entre sans le clic de l'admin.

/// <summary>Réglages des suggestions, relus à chaud (<c>Catalogue:Suggestions:*</c>).</summary>
public sealed class SuggestionOptions
{
    public const string Section = "Catalogue:Suggestions";

    public const int DefaultPerRun = 20;
    public const int DefaultMaxToTreat = 40;
    public const int DefaultPerListFetch = 100;

    /// <summary>Interrupteur : fermé, la tâche ne lit rien chez Deezer et ne dépose rien (à ouvrir quand on veut le premier lot).</summary>
    public bool Enabled { get; set; }

    /// <summary>Candidats déposés au plus à chaque passage.</summary>
    public int PerRun { get; set; } = DefaultPerRun;

    /// <summary>Le sas ne reçoit rien tant qu'il contient déjà autant de candidats à traiter (ni écartés, ni introuvables).</summary>
    public int MaxToTreat { get; set; } = DefaultMaxToTreat;

    /// <summary>Rang Deezer minimal d'un morceau suggéré ; 0 : aucun seuil (à calibrer sur le taux de réussite réel du pool).</summary>
    public int MinRank { get; set; }

    /// <summary>Morceaux lus au plus dans chaque liste.</summary>
    public int PerListFetch { get; set; } = DefaultPerListFetch;

    /// <summary>Lire aussi le palmarès du moment de Deezer.</summary>
    public bool IncludeChart { get; set; }

    /// <summary>
    /// Part visée de chaque tranche d'années du pool (en %, une par tranche de <see cref="PoolBalance.Bands"/>, 100 au total), pour la jauge de l'écran
    /// « Sources ». Pas de valeur initiale (le binder ajouterait aux éléments lus) : vide ou incohérent, <see cref="EffectiveYearTargets"/> rend le défaut.
    /// </summary>
    public List<int>? YearTargetPercents { get; set; }

    public IReadOnlyList<int> EffectiveYearTargets =>
        YearTargetPercents is { } t && t.Count == PoolBalance.DefaultTargets.Count && t.All(p => p >= 0) && t.Sum() == 100
            ? [.. t]
            : PoolBalance.DefaultTargets;

    public int EffectivePerRun => PerRun > 0 ? PerRun : DefaultPerRun;

    public int EffectiveMaxToTreat => MaxToTreat > 0 ? MaxToTreat : DefaultMaxToTreat;

    public int EffectivePerListFetch => PerListFetch is > 0 and <= 500 ? PerListFetch : DefaultPerListFetch;
}

/// <summary>Lance un passage de suggestion (tâche <c>catalogue-suggest-new</c>).</summary>
public sealed record SuggestNewTracks;

/// <summary>Compte rendu du passage, lu par <c>/jobs</c>.</summary>
/// <param name="Enabled">Faux : l'interrupteur est fermé, rien n'a été lu.</param>
/// <param name="ListsRead">Listes lues avec succès.</param>
/// <param name="ListsFailed">Listes sans réponse exploitable (Deezer indisponible, liste absente).</param>
/// <param name="Seen">Morceaux distincts vus dans les listes.</param>
/// <param name="Added">Candidats déposés dans le sas.</param>
/// <param name="Known">Écartés : déjà au pool (désactivés compris) ou déjà candidats (écartés compris).</param>
/// <param name="NoPreview">Écartés : Deezer n'a pas d'extrait.</param>
/// <param name="BelowRank">Écartés : rang Deezer sous le seuil.</param>
/// <param name="OtherVersion">Écartés : autre version d'un morceau déjà connu (même artiste, même titre).</param>
/// <param name="SasFull">Vrai : le sas contenait déjà assez de candidats à traiter, rien n'a été lu.</param>
public sealed record SuggestionRunResult(
    bool Enabled, int ListsRead, int ListsFailed, int Seen, int Added, int Known, int NoPreview, int BelowRank, int OtherVersion, bool SasFull)
{
    public static SuggestionRunResult Disabled => new(false, 0, 0, 0, 0, 0, 0, 0, 0, false);

    /// <summary>Un dictionnaire plutôt que le record : Hangfire n'écrit pas les propriétés à zéro.</summary>
    public Dictionary<string, int> ToReport() => new()
    {
        ["enabled"] = Enabled ? 1 : 0,
        ["listsRead"] = ListsRead,
        ["listsFailed"] = ListsFailed,
        ["seen"] = Seen,
        ["added"] = Added,
        ["known"] = Known,
        ["noPreview"] = NoPreview,
        ["belowRank"] = BelowRank,
        ["otherVersion"] = OtherVersion,
        ["sasFull"] = SasFull ? 1 : 0,
    };
}

/// <summary>
/// La clé qui reconnaît une autre version d'un morceau : l'artiste et le titre sans accents, sans casse, sans ponctuation, et sans ce qui est entre
/// parenthèses ou après « - » (« Titre (Radio Edit) », « Titre - Remastered 2011 »). Une approximation : elle rate un « feat. » placé ailleurs.
/// </summary>
public static class TrackNameKey
{
    public static string Of(string artist, string title) => Normalize(artist) + "|" + Normalize(SongPart(title));

    /// <summary>Le titre comme le compare <see cref="Of"/> : sans parenthèses ni suffixe « - ... ».</summary>
    public static string SongPart(string title)
    {
        var clean = TrackTitles.CleanDisplayTitle(title);
        var dash = clean.IndexOf(" - ", StringComparison.Ordinal);
        return dash > 0 ? clean[..dash] : clean;
    }

    /// <summary>Les mots du texte, sans accents ni ponctuation, séparés par une espace (même normalisation que <see cref="Of"/>, espaces gardées).</summary>
    public static string Words(string text) => Normalize(text, keepSpaces: true);

    /// <summary>La clé d'un artiste seul (même normalisation que <see cref="Of"/>) : de quoi retrouver ses morceaux au pool.</summary>
    public static string OfArtist(string artist) => Normalize(artist);

    private static string Normalize(string text, bool keepSpaces = false)
    {
        var builder = new StringBuilder(text.Length);
        foreach (var c in text.Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark)
                continue;
            if (char.IsLetterOrDigit(c))
                builder.Append(char.ToLowerInvariant(c));
            else if (keepSpaces && builder.Length > 0 && builder[^1] != ' ')
                builder.Append(' ');
        }

        return keepSpaces ? builder.ToString().TrimEnd() : builder.ToString();
    }
}

public static class SuggestNewTracksHandler
{
    // Pas de transaction Wolverine : la lecture des listes appelle Deezer (plusieurs secondes), et les candidats s'enregistrent d'un coup par le store.
    [NonTransactional]
    public static async Task<(SuggestionRunResult, OutgoingMessages)> Handle(
        SuggestNewTracks command, ICandidateStore candidates, ICatalogueStore catalogue, IFollowedPlaylistStore followed, ITrackListSource deezer,
        IOptionsMonitor<SuggestionOptions> suggestions, IOptionsMonitor<RefreshOptions> refresh, TimeProvider time,
        ILogger<SuggestNewTracks> logger, CancellationToken ct)
    {
        var outgoing = new OutgoingMessages();
        var options = suggestions.CurrentValue;
        if (!options.Enabled)
        {
            CatalogueLog.SuggestionsDisabled(logger);
            return (SuggestionRunResult.Disabled, outgoing);
        }

        var room = options.EffectiveMaxToTreat - await candidates.CountToTreatAsync(ct);
        if (room <= 0)
        {
            CatalogueLog.SuggestionsSasFull(logger, options.EffectiveMaxToTreat);
            return (SuggestionRunResult.Disabled with { Enabled = true, SasFull = true }, outgoing);
        }

        var limit = options.EffectivePerListFetch;
        var lookups = new List<TrackListLookup>();
        var playlistLookups = new List<(long PlaylistId, TrackListLookup Lookup)>();
        foreach (var playlist in await followed.ListAsync(ct))
        {
            var lookup = await deezer.GetPlaylistTracksAsync(playlist.DeezerPlaylistId, limit, ct);
            lookups.Add(lookup);
            playlistLookups.Add((playlist.DeezerPlaylistId, lookup));
        }

        if (options.IncludeChart)
            lookups.Add(await deezer.GetChartTracksAsync(limit, ct));

        // Pour chaque morceau, la première playlist qui le contient : c'est à elle qu'on compte le morceau déposé.
        var origin = new Dictionary<long, long>();
        // Et dans combien de playlists suivies lues il figure (le palmarès n'est pas une playlist suivie) : gardé sur le candidat.
        var playlistCounts = new Dictionary<long, int>();
        foreach (var (playlistId, lookup) in playlistLookups)
            if (lookup is TrackListLookup.Found found)
                foreach (var trackId in found.Tracks.Select(t => t.DeezerTrackId).Distinct())
                {
                    origin.TryAdd(trackId, playlistId);
                    playlistCounts[trackId] = playlistCounts.GetValueOrDefault(trackId) + 1;
                }

        var tracks = lookups.OfType<TrackListLookup.Found>().SelectMany(l => l.Tracks)
            .GroupBy(t => t.DeezerTrackId).Select(g => g.First()).ToList();
        var listsRead = lookups.Count(l => l is TrackListLookup.Found);

        var ids = tracks.Select(t => t.DeezerTrackId).ToList();
        var filter = await NewTrackFilter.LoadAsync(ids, catalogue, candidates, options.MinRank, ct);

        int skippedKnown = 0, noPreview = 0, belowRank = 0, otherVersion = 0;
        var chosen = new List<DeezerTrack>();
        // Les plus populaires d'abord : le rang Deezer départage quand il y a plus de morceaux neufs que de places.
        foreach (var track in tracks.OrderByDescending(t => t.Rank ?? 0).ThenBy(t => t.DeezerTrackId))
        {
            switch (filter.Check(track))
            {
                case NewTrackVerdict.Known:
                    skippedKnown++;
                    break;
                case NewTrackVerdict.NoPreview:
                    noPreview++;
                    break;
                case NewTrackVerdict.BelowRank:
                    belowRank++;
                    break;
                case NewTrackVerdict.OtherVersion:
                    otherVersion++;
                    break;
                default:
                    if (chosen.Count < Math.Min(options.EffectivePerRun, room))
                        chosen.Add(track);
                    break;
            }
        }

        var now = time.GetUtcNow();
        var created = chosen
            .Select(t => Candidate.CreateSuggested(t.DeezerTrackId, now, playlistCounts.GetValueOrDefault(t.DeezerTrackId) is > 0 and var count ? count : null))
            .ToList();
        if (created.Count > 0)
        {
            await candidates.AddSuggestionsAsync(created, ct);
            // Lus ensuite chez Deezer (année, album), par lots espacés comme les imports : le quota reste respecté.
            CandidateBatches.Schedule(outgoing, [.. created.Select(c => c.Id)], refresh.CurrentValue, ids => new ReadCandidates(ids));
        }

        // Les playlists lues avec succès notent leur passage (même à zéro) ; celles qui n'ont pas répondu gardent leur dernier succès.
        var addedByPlaylist = playlistLookups.Where(l => l.Lookup is TrackListLookup.Found).ToDictionary(l => l.PlaylistId, _ => 0);
        foreach (var track in chosen)
            if (origin.TryGetValue(track.DeezerTrackId, out var playlistId) && addedByPlaylist.ContainsKey(playlistId))
                addedByPlaylist[playlistId]++;
        await followed.RecordRunAsync(addedByPlaylist, now, ct);

        var result = new SuggestionRunResult(
            true, listsRead, lookups.Count - listsRead, tracks.Count, created.Count, skippedKnown, noPreview, belowRank, otherVersion, false);
        CatalogueLog.SuggestionsRun(logger, result.ListsRead, result.ListsFailed, result.Seen, result.Added, result.Known);
        return (result, outgoing);
    }
}

/// <summary>
/// Tâche <c>catalogue-suggest-new</c> : le lundi à 9 h UTC, jamais au staging (même IP, même quota Deezer, piège 16). Se lance aussi à la main depuis
/// <c>/jobs</c>. Interrupteur <c>Catalogue:Suggestions:Enabled</c> fermé par défaut. Échoue (visible dans <c>/jobs</c>) si aucune liste n'a répondu.
/// </summary>
public sealed class SuggestNewTracksJob(IMessageBus bus) : IScheduledJob
{
    public const string Id = "catalogue-suggest-new";
    public const string DefaultCron = "0 9 * * 1";

    [DisableConcurrentExecution(timeoutInSeconds: 600)]
    [AutomaticRetry(Attempts = 0)]
    public async Task<object?> RunAsync(CancellationToken cancellationToken)
    {
        var result = await bus.InvokeAsync<SuggestionRunResult>(new SuggestNewTracks(), cancellationToken);
        if (result is { Enabled: true, SasFull: false, ListsRead: 0 })
            throw new InvalidOperationException("Aucune liste Deezer n'a pu être lue (sans réponse ou supprimée) : rien n'a été suggéré.");
        return result.ToReport();
    }
}
