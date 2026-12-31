using FluentValidation;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Catalogue.Domain;
using InSeconds.Api.Modules.Players.Contracts;
using InSeconds.Deezer;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using Wolverine;
using Wolverine.Attributes;
using Wolverine.Http;

namespace InSeconds.Api.Modules.Catalogue.Application;

// Le sas de l'admin (« À valider ») : des morceaux de Deezer qui attendent la décision de l'admin avant d'entrer dans le pool. Ils sont lus chez
// Deezer en arrière-plan, par lots espacés comme le contrôle nocturne (Deezer limite à ~50 requêtes / 5 s, piège 16) ; l'admin les écoute, puis les
// ajoute (même logique que l'ajout à la main) ou les écarte. Rien n'entre au pool sans son clic.

/// <summary>Les messages d'un lot sont envoyés l'un après l'autre, espacés de <see cref="RefreshOptions.BatchDelay"/> : le premier tout de suite.</summary>
internal static class CandidateBatches
{
    public static void Schedule(OutgoingMessages outgoing, IReadOnlyList<int> ids, RefreshOptions options, Func<IReadOnlyList<int>, object> message)
    {
        var size = options.EffectiveBatchSize;
        var batch = 0;
        for (var offset = 0; offset < ids.Count; offset += size, batch++)
        {
            var current = message([.. ids.Skip(offset).Take(size)]);
            var delay = TimeSpan.FromTicks(options.BatchDelay.Ticks * batch);
            if (delay <= TimeSpan.Zero)
                outgoing.Add(current);
            else
                outgoing.Delay(current, delay);
        }
    }
}

public static class ListCandidatesEndpoint
{
    public static ProblemDetails Validate([FromQuery] string? sort) =>
        CandidateSort.IsValid(sort) ? WolverineContinue.NoProblems : CatalogueProblems.InvalidCandidateSort();

    /// <summary>
    /// <c>GET /api/admin/catalogue/candidates?sort=default|rank|fans|rate|added</c> : tout le sas (écartés compris), dans l'ordre d'import, ou trié par
    /// l'indicateur demandé (du plus fort au plus faible, les valeurs vides à la fin : <see cref="CandidateSort"/>). L'écran le relit tant que des candidats
    /// sont <c>pending</c> ou en cours d'ajout. Un candidat proposé par des contributeurs porte le nombre de propositions et le pseudo du premier
    /// proposant (absent si son compte a été effacé : ses propositions ont disparu avec lui). Un candidat au vote qui a des voix porte les pseudos des votants
    /// par réponse. Chaque candidat porte aussi les fans de son artiste, le
    /// nombre de playlists suivies qui le contenaient, le morceau proche (au pool ou au sas) et le taux « Trouvé » des morceaux de son artiste déjà au pool (calculé ici, rien de stocké).
    /// 400 <c>catalogue.invalid_candidate_sort</c> pour un tri inconnu.
    /// </summary>
    [WolverineGet("/api/admin/catalogue/candidates", OperationId = "listCandidates")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    public static async Task<IReadOnlyList<CandidateItem>> Get(
        [FromQuery] string? sort, ICatalogueQueries queries, ITrackPoolUsage usage, IPlayerDirectory directory, IOptionsMonitor<VoteOptions> votes,
        CancellationToken ct)
    {
        var minVotes = votes.CurrentValue.EffectiveMinVotes;
        // Un résultat de vote n'est assez solide qu'à partir du minimum réglé de voix.
        var items = await WithVotesAsync(await queries.ListCandidatesAsync(ct), queries, directory, minVotes, ct);
        items = await WithSimilarAsync(items, queries, ct);
        var rates = await ArtistRates.ComputeAsync(items.Select(i => i.Artist), queries, usage, ct);
        items =
        [
            .. items.Select(i => i.Artist is { Length: > 0 } artist && rates.TryGetValue(TrackNameKey.OfArtist(artist), out var rate)
                ? i with { ArtistFoundPercent = rate.Percent, ArtistAnswerCount = rate.AnswerCount, ArtistPoolTrackCount = rate.PoolTrackCount }
                : i),
        ];
        var summaries = await queries.SummarizeProposalsAsync([.. items.Where(i => i.Source == "contributor").Select(i => i.DeezerTrackId)], ct);
        if (summaries.Count == 0)
            return CandidateSort.Apply(items, sort);
        var pseudos = await directory.GetPseudosAsync([.. summaries.Values.Select(s => s.FirstPlayerId).Distinct()], ct);
        return CandidateSort.Apply(
            [
                .. items.Select(i => summaries.TryGetValue(i.DeezerTrackId, out var summary)
                    ? i with { ProposalCount = summary.Count, ProposedBy = pseudos.GetValueOrDefault(summary.FirstPlayerId) }
                    : i),
            ],
            sort);
    }

    /// <summary>Le morceau proche de chaque candidat (<see cref="CandidateSimilarity"/>) : d'abord au pool, sinon au sas.</summary>
    private static async Task<List<CandidateItem>> WithSimilarAsync(IReadOnlyList<CandidateItem> items, ICatalogueQueries queries, CancellationToken ct)
    {
        var pool = await queries.ListPoolIdentitiesAsync(ct);
        var sas = await queries.ListSasIdentitiesAsync(ct);
        // Les écartés aussi sont jugés (leur vue les montre), avec leur ISRC, contre le pool et le sas à traiter.
        var codes = sas.ToDictionary(c => c.Id, c => c.Isrc);
        var judged = items.Where(i => i is { Artist: not null, Title: not null })
            .Select(i => new TrackIdentity(i.Id, i.DeezerTrackId, i.Artist!, i.Title!, i.ReleaseYear, codes.GetValueOrDefault(i.Id)))
            .ToList();
        var similar = CandidateSimilarity.FindAll(judged, pool, sas);
        return [.. items.Select(i => similar.TryGetValue(i.Id, out var track) ? i with { Similar = track } : i)];
    }

    /// <summary>
    /// Les totaux et les votants, d'une seule lecture des voix. Les totaux suivent le candidat (retiré du vote compris) ; les pseudos ne sortent
    /// que pour un morceau au vote, seul endroit où l'écran les montre.
    /// </summary>
    private static async Task<List<CandidateItem>> WithVotesAsync(
        IReadOnlyList<CandidateItem> items, ICatalogueQueries queries, IPlayerDirectory directory, int minVotes, CancellationToken ct)
    {
        var byCandidate = (await queries.ListCandidateBallotsAsync(ct)).ToLookup(b => b.CandidateId);
        var shown = items.Where(i => i is { InVote: true, IsDismissed: false }).Select(i => i.Id).ToHashSet();
        var voterIds = byCandidate.Where(g => shown.Contains(g.Key)).SelectMany(g => g).Select(b => b.PlayerId).Distinct().ToList();
        var pseudos = await directory.GetPseudosAsync(voterIds, ct);
        IReadOnlyList<string> Names(IEnumerable<CandidateBallot> votes, VoteChoice choice) =>
            [.. votes.Where(b => b.Choice == choice && pseudos.ContainsKey(b.PlayerId)).Select(b => pseudos[b.PlayerId])];
        return
        [
            .. items.Select(i =>
            {
                var votes = byCandidate[i.Id].ToList();
                return i with
                {
                    VotesYes = votes.Count(b => b.Choice == VoteChoice.Yes),
                    VotesNo = votes.Count(b => b.Choice == VoteChoice.No),
                    VotesUnknown = votes.Count(b => b.Choice == VoteChoice.DoesNotKnow),
                    // Un résultat de vote n'est assez solide qu'à partir du minimum réglé de voix.
                    VoteResultReady = votes.Count >= minVotes,
                    Voters = shown.Contains(i.Id) && votes.Count > 0
                        ? new CandidateVoters(Names(votes, VoteChoice.Yes), Names(votes, VoteChoice.No), Names(votes, VoteChoice.DoesNotKnow))
                        : null,
                };
            }),
        ];
    }
}

/// <summary>
/// Lit chez Deezer ces candidats (un lot : le message est envoyé avec la pause voulue avant lui). Le morceau d'abord (pas encore lu, ou lu avant que
/// l'artiste soit noté), puis les fans de son artiste : le même message sert à la lecture d'un candidat neuf et à « Relire les fans ».
/// </summary>
public sealed record ReadCandidates(IReadOnlyList<int> CandidateIds);

public static class ReadCandidatesHandler
{
    // Pas de transaction Wolverine : la lecture appelle Deezer, et chaque candidat est enregistré tout de suite par le store.
    [NonTransactional]
    public static async Task<OutgoingMessages> Handle(
        ReadCandidates message, ICandidateStore store, ITrackMetadataSource deezer, IArtistLookup artists, TimeProvider time,
        IOptionsMonitor<RefreshOptions> refresh, ILogger<ReadCandidates> logger, CancellationToken ct)
    {
        var outgoing = new OutgoingMessages();
        var candidates = await store.ListCandidatesToReadAsync(message.CandidateIds, ct);
        if (candidates.Count == 0)
            return outgoing;

        // Ceux dont le morceau est lu ici pour la première fois : leur clip est cherché ensuite (pas celui d'un candidat dont on relit les fans).
        var firstRead = candidates.Where(c => c.NeedsTrackRead).ToList();
        var tracksRead = await ReadTracksAsync(candidates, store, deezer, time, logger, ct);
        await ReadArtistFansAsync(candidates, tracksRead > 0, store, artists, time, refresh.CurrentValue, logger, ct);

        // Le message re-filtre par le store (lu, ni écarté ni en cours d'ajout, sans clip ni état) : on envoie les identifiants tels quels.
        var toLookUp = firstRead.Select(c => c.Id).ToList();
        if (toLookUp.Count > 0)
        {
            outgoing.Add(new LookupCandidateVideos(toLookUp));
            outgoing.Add(new LookupCandidateMusicBrainz(toLookUp));
        }
        return outgoing;
    }

    /// <summary>Lit les morceaux qui doivent l'être ; rend le nombre d'appels faits à Deezer.</summary>
    private static async Task<int> ReadTracksAsync(
        IReadOnlyList<Candidate> candidates, ICandidateStore store, ITrackMetadataSource deezer, TimeProvider time, ILogger logger, CancellationToken ct)
    {
        var toRead = candidates.Where(c => c.NeedsTrackRead).ToList();
        if (toRead.Count == 0)
            return 0;

        var lookups = await Task.WhenAll(toRead.Select(c => deezer.GetTrackAsync(c.DeezerTrackId, ct)));
        var now = time.GetUtcNow();
        var read = new List<Candidate>();
        int notFound = 0, unavailable = 0;
        for (var i = 0; i < toRead.Count; i++)
        {
            switch (lookups[i])
            {
                case TrackMetadataLookup.Found found:
                    toRead[i].RecordRead(TrackMapping.ToMetadata(found.Track), now);
                    read.Add(toRead[i]);
                    break;
                case TrackMetadataLookup.NotFound:
                    toRead[i].RecordNotFound(now);
                    read.Add(toRead[i]);
                    notFound++;
                    break;
                default:
                    // Deezer n'a pas répondu (quota, panne) : le candidat reste à lire, « Relire » le reprend.
                    unavailable++;
                    break;
            }
        }

        await store.SaveCandidateReadsAsync(read, ct);
        CatalogueLog.CandidatesRead(logger, read.Count - notFound, notFound, unavailable);
        return toRead.Count;
    }

    /// <summary>
    /// Lit les fans des artistes des candidats lus : **un appel par artiste distinct**, et aucun pour un artiste dont un autre candidat a déjà les
    /// fans. Une pause d'un lot sépare les appels morceaux et les appels artistes d'un même message (même quota Deezer, piège 16). Pas de réponse
    /// (<c>Unavailable</c>) ou artiste absent : les fans restent vides, le passage suivant les redemande ; ils ne valent jamais zéro faute de réponse.
    /// </summary>
    private static async Task ReadArtistFansAsync(
        IReadOnlyList<Candidate> candidates, bool tracksWereRead, ICandidateStore store, IArtistLookup artists, TimeProvider time,
        RefreshOptions options, ILogger logger, CancellationToken ct)
    {
        var needFans = candidates.Where(c => c.NeedsArtistFans && c.ArtistId is not null).ToList();
        if (needFans.Count == 0)
            return;

        var artistIds = needFans.Select(c => c.ArtistId!.Value).Distinct().ToList();
        var known = await store.FindKnownArtistFansAsync(artistIds, ct);
        var toAsk = artistIds.Where(id => !known.ContainsKey(id)).ToList();

        var fansByArtist = new Dictionary<long, int>(known);
        int notFound = 0, unavailable = 0;
        if (toAsk.Count > 0)
        {
            if (tracksWereRead && options.BatchDelay > TimeSpan.Zero)
                await Task.Delay(options.BatchDelay, time, ct);
            var lookups = await Task.WhenAll(toAsk.Select(id => artists.GetArtistAsync(id, ct)));
            for (var i = 0; i < toAsk.Count; i++)
            {
                switch (lookups[i])
                {
                    case ArtistLookup.Found found:
                        fansByArtist[toAsk[i]] = found.Fans;
                        break;
                    case ArtistLookup.NotFound:
                        notFound++;
                        break;
                    default:
                        unavailable++;
                        break;
                }
            }
        }

        var saved = new List<Candidate>();
        foreach (var candidate in needFans)
        {
            if (!fansByArtist.TryGetValue(candidate.ArtistId!.Value, out var fans))
                continue;
            candidate.RecordArtistFans(fans);
            saved.Add(candidate);
        }

        await store.SaveArtistFansAsync(saved, ct);
        CatalogueLog.ArtistFansRead(logger, toAsk.Count - notFound - unavailable, known.Count, notFound, unavailable);
    }
}

public sealed record RereadCandidatesResult(int Count);

public static class RereadCandidatesEndpoint
{
    public static async Task<IReadOnlyList<int>> LoadAsync(ICandidateStore store, CancellationToken ct) => await store.ListPendingCandidateIdsAsync(ct);

    /// <summary><c>POST /api/admin/catalogue/candidates/reread</c> : relance la lecture des candidats que Deezer n'avait pas pu renseigner.</summary>
    [WolverinePost("/api/admin/catalogue/candidates/reread", OperationId = "rereadCandidates")]
    public static (RereadCandidatesResult, OutgoingMessages) Post([NotBody] IReadOnlyList<int> pending, IOptionsMonitor<RefreshOptions> options)
    {
        var messages = new OutgoingMessages();
        CandidateBatches.Schedule(messages, pending, options.CurrentValue, ids => new ReadCandidates(ids));
        return (new RereadCandidatesResult(pending.Count), messages);
    }
}

/// <param name="Count">Les candidats mis en file : ceux dont les fans de l'artiste ne sont pas connus.</param>
public sealed record RereadFansResult(int Count);

public static class RereadFansEndpoint
{
    public static async Task<IReadOnlyList<int>> LoadAsync(ICandidateStore store, CancellationToken ct) => await store.ListMissingFansCandidateIdsAsync(ct);

    /// <summary>
    /// <c>POST /api/admin/catalogue/candidates/reread-fans</c> : remet à la lecture les candidats du sas dont les fans de l'artiste sont vides (ceux d'avant
    /// la colonne, ou que Deezer n'avait pas renseignés) : le même message que la lecture des candidats, par lots espacés, **un appel par artiste distinct**.
    /// Idempotent : un candidat qui a ses fans n'est pas relu, et deux clics de suite ne lisent pas deux fois (le message relit l'état au moment de
    /// passer). Rend le nombre de candidats mis en file.
    /// </summary>
    [WolverinePost("/api/admin/catalogue/candidates/reread-fans", OperationId = "rereadCandidateFans")]
    public static (RereadFansResult, OutgoingMessages) Post([NotBody] IReadOnlyList<int> missing, IOptionsMonitor<RefreshOptions> options, ILogger<RereadFansResult> logger)
    {
        var messages = new OutgoingMessages();
        CandidateBatches.Schedule(messages, missing, options.CurrentValue, ids => new ReadCandidates(ids));
        CatalogueLog.ArtistFansRereadQueued(logger, missing.Count);
        return (new RereadFansResult(missing.Count), messages);
    }
}

/// <summary>Lance « Relire les fans » (bouton « Relire les fans » de Sources).</summary>
public sealed record RereadArtistFans;

public static class RereadArtistFansHandler
{
    public static async Task<(RereadFansResult, OutgoingMessages)> Handle(
        RereadArtistFans command, ICandidateStore store, IOptionsMonitor<RefreshOptions> options, ILogger<RereadArtistFans> logger, CancellationToken ct)
    {
        var missing = await store.ListMissingFansCandidateIdsAsync(ct);
        var messages = new OutgoingMessages();
        CandidateBatches.Schedule(messages, missing, options.CurrentValue, ids => new ReadCandidates(ids));
        CatalogueLog.ArtistFansRereadQueued(logger, missing.Count);
        return (new RereadFansResult(missing.Count), messages);
    }
}

/// <param name="Dismissed">Vrai : les écarter ; faux : les remettre dans le sas.</param>
public sealed record DismissCandidates(IReadOnlyList<int> CandidateIds, bool Dismissed);

public sealed class DismissCandidatesValidator : AbstractValidator<DismissCandidates>
{
    public DismissCandidatesValidator()
    {
        RuleFor(x => x.CandidateIds).NotEmpty().Must(i => i is null || i.Count <= Candidate.MaxImport)
            .WithMessage($"Au plus {Candidate.MaxImport} candidats à la fois.");
    }
}

/// <summary>Ce que l'écart a chargé : les candidats, et les propositions et les votes des contributeurs pour leurs morceaux.</summary>
public sealed record DismissPlan(IReadOnlyList<Candidate> Candidates, IReadOnlyList<CandidateProposal> Proposals, IReadOnlyList<CandidateVoteHistory> Votes);

public static class DismissCandidatesEndpoint
{
    public static async Task<DismissPlan> LoadAsync(
        DismissCandidates request, ICandidateStore store, ICandidateProposalStore proposals, ICandidateVoteStore votes, CancellationToken ct)
    {
        var candidates = await store.FindCandidatesAsync(request.CandidateIds.Distinct().ToList(), ct);
        var deezerIds = candidates.Select(c => c.DeezerTrackId).ToList();
        return new DismissPlan(candidates, await proposals.FindByDeezerIdsAsync(deezerIds, ct), await votes.FindHistoryByDeezerIdsAsync(deezerIds, ct));
    }

    /// <summary>
    /// <c>PUT /api/admin/catalogue/candidates/dismissed</c> <c>{ candidateIds, dismissed }</c> : écarte ces candidats (ils restent dans le sas, écartés,
    /// pour ne pas être importés de nouveau) ou les remet, 204. Un candidat inconnu ou en cours d'ajout est ignoré.
    /// </summary>
    [WolverinePut("/api/admin/catalogue/candidates/dismissed", OperationId = "dismissCandidates")]
    [EmptyResponse]
    public static void Put(DismissCandidates request, [NotBody] DismissPlan plan, TimeProvider time)
    {
        var now = time.GetUtcNow();
        foreach (var candidate in plan.Candidates.Where(c => !c.IsAdding(now)))
        {
            CandidateDismissal.Apply(candidate, request.Dismissed, plan.Proposals, plan.Votes, now);
        }
    }
}

/// <summary>L'écart d'un candidat et sa remise au sas, une seule règle pour l'admin et pour un contributeur qui repropose un morceau écarté.</summary>
public static class CandidateDismissal
{
    public static void Apply(
        Candidate candidate, bool dismissed, IEnumerable<CandidateProposal> proposals, IEnumerable<CandidateVoteHistory> votes, DateTimeOffset now)
    {
        candidate.SetDismissed(dismissed, now);
        // Un candidat écarté n'est plus à voter (ses voix sont gardées : l'admin le remet au vote s'il revient).
        if (dismissed)
            candidate.CloseVote();
        // Les propositions et les votes des contributeurs pour ce morceau suivent la décision (écart annulé : de nouveau en attente).
        var outcome = dismissed ? ProposalOutcome.Dismissed : ProposalOutcome.Pending;
        foreach (var proposal in proposals.Where(p => p.DeezerTrackId == candidate.DeezerTrackId))
            proposal.Decide(outcome, now);
        foreach (var vote in votes.Where(v => v.DeezerTrackId == candidate.DeezerTrackId))
            vote.Decide(outcome, now);
    }
}

public sealed record AddCandidates(IReadOnlyList<int> CandidateIds);

/// <param name="Queued">Les candidats dont l'ajout est lancé : ils quittent le sas dès que le lot passe.</param>
/// <param name="Skipped">Ceux qui ne peuvent pas l'être : inconnus, pas lus, sans extrait, écartés, déjà en cours d'ajout ou déjà au pool.</param>
public sealed record AddCandidatesResult(int Queued, int Skipped);

public sealed class AddCandidatesValidator : AbstractValidator<AddCandidates>
{
    public AddCandidatesValidator()
    {
        RuleFor(x => x.CandidateIds).NotEmpty().Must(i => i is null || i.Count <= Candidate.MaxImport)
            .WithMessage($"Au plus {Candidate.MaxImport} candidats à la fois.");
    }
}

/// <summary>Ce que la demande d'ajout a chargé : les candidats qui peuvent l'être, et le nombre de ceux qui ne le peuvent pas.</summary>
public sealed record CandidatesAddPlan(IReadOnlyList<Candidate> Eligible, int Skipped);

public static class AddCandidatesEndpoint
{
    public static async Task<CandidatesAddPlan> LoadAsync(
        AddCandidates request, ICatalogueStore store, ICandidateStore candidateStore, TimeProvider time, CancellationToken ct)
    {
        var now = time.GetUtcNow();
        var wanted = request.CandidateIds.Distinct().ToList();
        var candidates = await candidateStore.FindCandidatesAsync(wanted, ct);
        var inPool = await store.DeezerIdsInPoolAsync([.. candidates.Select(c => c.DeezerTrackId)], ct);
        var eligible = candidates.Where(c => c.CanBeAdded(now) && !inPool.Contains(c.DeezerTrackId)).ToList();
        return new CandidatesAddPlan(eligible, wanted.Count - eligible.Count);
    }

    /// <summary>
    /// <c>POST /api/admin/catalogue/candidates/add</c> <c>{ candidateIds }</c> : demande l'ajout au pool de ces candidats. Ils sont ajoutés en
    /// arrière-plan, par lots espacés (une lecture d'album chez Deezer par morceau), avec la logique de l'ajout à la main ; chacun quitte le sas
    /// une fois ajouté.
    /// </summary>
    [WolverinePost("/api/admin/catalogue/candidates/add", OperationId = "addCandidates")]
    public static (AddCandidatesResult, OutgoingMessages) Post(
        AddCandidates request, [NotBody] CandidatesAddPlan plan, IOptionsMonitor<RefreshOptions> options, TimeProvider time)
    {
        var now = time.GetUtcNow();
        foreach (var candidate in plan.Eligible)
            candidate.RequestAdd(now);

        var messages = new OutgoingMessages();
        CandidateBatches.Schedule(messages, [.. plan.Eligible.Select(c => c.Id)], options.CurrentValue, ids => new AddCandidatesToCatalogue(ids));
        return (new AddCandidatesResult(plan.Eligible.Count, plan.Skipped), messages);
    }
}

/// <summary>Ajoute au pool ces candidats dont l'ajout est demandé (un lot).</summary>
public sealed record AddCandidatesToCatalogue(IReadOnlyList<int> CandidateIds);

public static class AddCandidatesToCatalogueHandler
{
    // La transaction est celle de Wolverine : les morceaux ajoutés et les candidats retirés s'enregistrent ensemble. Un lot, c'est 10 lectures
    // d'album au plus (quelques secondes).
    public static async Task<OutgoingMessages> Handle(
        AddCandidatesToCatalogue message, ICatalogueStore store, ICandidateStore candidateStore, ICandidateProposalStore proposals,
        ICandidateVoteStore votes, IAlbumSource albums, IOptionsMonitor<WaveformOptions> waveformOptions, TimeProvider time,
        ILogger<AddCandidatesToCatalogue> logger, CancellationToken ct)
    {
        var outgoing = new OutgoingMessages();
        var requested = (await candidateStore.FindCandidatesAsync(message.CandidateIds, ct)).Where(c => c.AddRequestedAt is not null).ToList();
        if (requested.Count == 0)
            return outgoing;

        var inPool = await store.DeezerIdsInPoolAsync([.. requested.Select(c => c.DeezerTrackId)], ct);
        var toAdd = requested.Where(c => c.Status == CandidateStatus.Ready && !inPool.Contains(c.DeezerTrackId)).ToList();
        // Déjà au pool entre-temps (ajouté à la main) : il quitte le sas sans doublon.
        foreach (var gone in requested.Except(toAdd))
            candidateStore.RemoveCandidate(gone);
        // Les propositions des contributeurs pour ces morceaux : ajoutés au pool (par l'admin ou à la main), la décision est « ajouté ».
        var proposed = await proposals.FindByDeezerIdsAsync([.. requested.Select(c => c.DeezerTrackId)], ct);
        var decidedAt = time.GetUtcNow();
        foreach (var proposal in proposed)
            proposal.Decide(ProposalOutcome.Added, decidedAt);
        // Les votes de ces morceaux : leur historique note « ajouté » (les voix du sas partent avec le candidat).
        foreach (var vote in await votes.FindHistoryByDeezerIdsAsync([.. requested.Select(c => c.DeezerTrackId)], ct))
            vote.Decide(ProposalOutcome.Added, decidedAt);

        // Les genres se lisent sur l'album : une réponse indisponible n'empêche pas l'ajout, le contrôle nocturne les rattrape.
        var lookups = await Task.WhenAll(toAdd.Select(c => c.AlbumId is { } albumId ? albums.GetAlbumAsync(albumId, ct) : Task.FromResult<AlbumLookup?>(null)!));
        // Les genres d'un lot se réunissent d'un coup : deux morceaux d'un même genre neuf ne le créent pas deux fois.
        var genres = await TrackMapping.EnsureAlbumGenresAsync(lookups, store, ct);

        var now = time.GetUtcNow();
        var withPreview = false;
        for (var i = 0; i < toAdd.Count; i++)
        {
            // Comme l'ajout à la main : un seul code pour créer le morceau, noter ses genres et programmer sa forme d'onde.
            var track = TrackMapping.NewTrack(toAdd[i].ToMetadata(), lookups[i], genres, now);
            await store.AddAsync(track, ct);
            candidateStore.RemoveCandidate(toAdd[i]);
            withPreview |= track.HasPreview;
        }

        TrackMapping.ScheduleWaveform(outgoing, waveformOptions.CurrentValue, withPreview);
        CatalogueLog.CandidatesAdded(logger, toAdd.Count, requested.Count - toAdd.Count);
        return outgoing;
    }
}

/// <summary>L'adresse de l'extrait d'un candidat, signée : elle expire au bout de 15 min (piège 14).</summary>
public sealed record CandidatePreview(string Url);

/// <summary>Ce que l'écoute d'un candidat a trouvé : le candidat, et la réponse de Deezer pour son extrait.</summary>
public sealed record CandidatePreviewLookup(Candidate? Candidate, PreviewLookup? Preview);

public static class GetCandidatePreviewEndpoint
{
    public static async Task<CandidatePreviewLookup> LoadAsync(int id, ICandidateStore store, IPreviewProvider previews, CancellationToken ct)
    {
        var candidate = await store.FindCandidateAsync(id, ct);
        return candidate is null
            ? new CandidatePreviewLookup(null, null)
            : new CandidatePreviewLookup(candidate, await previews.GetPreviewAsync(candidate.DeezerTrackId, ct));
    }

    public static ProblemDetails Validate(CandidatePreviewLookup lookup) => lookup switch
    {
        { Candidate: null } => CatalogueProblems.CandidateNotFound(),
        { Preview: PreviewLookup.Unavailable } => CatalogueProblems.DeezerUnavailable(),
        { Preview: PreviewLookup.Missing } => CatalogueProblems.CandidatePreviewMissing(),
        _ => WolverineContinue.NoProblems,
    };

    /// <summary>
    /// <c>GET /api/admin/catalogue/candidates/{id}/preview</c> : une adresse d'extrait neuve (demandée à Deezer à chaque clic, car elle expire).
    /// 404 si le candidat n'existe pas, 422 <c>catalogue.candidate_preview_missing</c> si Deezer n'a pas d'extrait, 503 si Deezer ne répond pas.
    /// </summary>
    [WolverineGet("/api/admin/catalogue/candidates/{id}/preview", OperationId = "getCandidatePreview")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status503ServiceUnavailable)]
    public static CandidatePreview Get([NotBody] CandidatePreviewLookup lookup) => new(((PreviewLookup.Found)lookup.Preview!).Url);
}
