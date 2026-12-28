using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Catalogue.Domain;
using InSeconds.MusicBrainz;
using Microsoft.Extensions.Options;
using Wolverine;
using Wolverine.Attributes;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Catalogue.Application;

// La ligne MusicBrainz de l'écran « Sources » : où en est la vérification des années, et « Vérifier », qui la lance sans attendre la nuit.

/// <param name="Enabled">Le coupe-circuit de la vérification du pool (<c>Catalogue:MusicBrainz:Enabled</c>).</param>
/// <param name="PoolTotal">Les morceaux actifs du pool.</param>
/// <param name="PoolChecked">Ceux pour qui MusicBrainz a répondu (avec ou sans information).</param>
/// <param name="CandidatesTotal">Les candidats du sas lus et non écartés.</param>
/// <param name="LastCheckedAt">La dernière réponse reçue pour un morceau du pool.</param>
/// <param name="LastCheckedCount">Les morceaux du pool vérifiés ce jour-là (UTC).</param>
/// <param name="Waiting">Les morceaux du pool sans réponse, par artiste puis titre.</param>
public sealed record MusicBrainzSourceStatus(
    bool Enabled, int PoolTotal, int PoolChecked, int CandidatesTotal, int CandidatesChecked, DateTimeOffset? LastCheckedAt, int LastCheckedCount,
    IReadOnlyList<UncheckedTrack> Waiting);

/// <param name="HasIsrc">Faux : le code qui sert à l'interroger n'est pas encore lu chez Deezer (contrôle de nuit).</param>
public sealed record UncheckedTrack(int Id, string Artist, string Title, bool HasIsrc);

/// <summary>Ce que la base sait de la vérification ; le coupe-circuit s'ajoute à la lecture.</summary>
public sealed record MusicBrainzCoverage(
    int PoolTotal, int PoolChecked, int CandidatesTotal, int CandidatesChecked, DateTimeOffset? LastCheckedAt, int LastCheckedCount,
    IReadOnlyList<UncheckedTrack> Waiting)
{
    public MusicBrainzSourceStatus ToStatus(bool enabled) =>
        new(enabled, PoolTotal, PoolChecked, CandidatesTotal, CandidatesChecked, LastCheckedAt, LastCheckedCount, Waiting);
}

/// <summary>Demander à MusicBrainz l'année et le pays de ces morceaux du pool.</summary>
public sealed record VerifyPoolYears(IReadOnlyList<int> TrackIds);

public static class VerifyPoolYearsHandler
{
    // Cinq morceaux, même sans réponse (10 s d'attente chacun, deux essais au plus sur un refus), tiennent sous le délai d'exécution de Wolverine (60 s) :
    // le reste de la liste repart dans un message suivant.
    public const int BatchSize = 5;

    [NonTransactional]
    public static async Task<OutgoingMessages> Handle(
        VerifyPoolYears message, ICatalogueStore store, ITrackPoolUsage usage, IRecordingLookup musicBrainz, TimeProvider time,
        IOptionsMonitor<MusicBrainzOptions> options, ILogger<VerifyPoolYears> logger, CancellationToken ct)
    {
        var outgoing = new OutgoingMessages();
        var tracks = await store.ListByIdsAsync([.. message.TrackIds.Take(BatchSize)], ct);
        var (asked, _, unanswered) = await MusicBrainzEnrichment.UpdateAsync(tracks, store, usage, musicBrainz, time, options.CurrentValue, logger, ct);

        // Aucune réponse à tout ce qui a été demandé : MusicBrainz est en panne, le reste attendra la nuit.
        var down = asked > 0 && unanswered == asked;
        if (!down && message.TrackIds.Count > BatchSize)
            outgoing.Add(new VerifyPoolYears([.. message.TrackIds.Skip(BatchSize)]));
        return outgoing;
    }
}

/// <param name="Queued">Les morceaux du pool mis en file.</param>
public sealed record VerifyMusicBrainzResponse(int Queued);

public static class VerifyMusicBrainzEndpoint
{
    public static async Task<IReadOnlyList<Track>> LoadAsync(ICatalogueStore store, CancellationToken ct) =>
        await store.ListRefreshCandidatesAsync(ct);

    /// <summary>
    /// <c>POST /api/admin/catalogue/sources/musicbrainz</c> : met en file les morceaux du pool à vérifier et les candidats du sas sans fiche.
    /// Coupe-circuit fermé : aucun morceau du pool ne part (les fiches du sas l'ignorent).
    /// </summary>
    [WolverinePost("/api/admin/catalogue/sources/musicbrainz", OperationId = "verifyMusicBrainz")]
    public static (VerifyMusicBrainzResponse, OutgoingMessages) Post(
        [NotBody] IReadOnlyList<Track> tracks, IOptionsMonitor<MusicBrainzOptions> options, TimeProvider time)
    {
        var messages = new OutgoingMessages();
        int[] due = options.CurrentValue.Enabled
            ? [.. tracks.Where(t => t.NeedsMusicBrainz(time.GetUtcNow(), MusicBrainzEnrichment.RecheckAfter)).Select(t => t.Id)]
            : [];
        if (due.Length > 0)
        {
            // Mélangés : des codes qui échouent toujours ne doivent pas tenir la tête et arrêter la file.
            Random.Shared.Shuffle(due);
            messages.Add(new VerifyPoolYears(due));
        }

        messages.Add(new BackfillCandidateMusicBrainz());
        return (new VerifyMusicBrainzResponse(due.Length), messages);
    }
}
