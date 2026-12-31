using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Catalogue.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace InSeconds.Api.Modules.Catalogue.Persistence;

public sealed class EfCatalogueQueries(InSecondsDbContext db, TimeProvider time) : ICatalogueQueries
{
    public async Task<IReadOnlyList<TrackRow>> ListTracksAsync(CancellationToken ct) =>
        await db.Set<Track>().AsNoTracking()
            .OrderBy(t => t.Artist).ThenBy(t => t.Title).ThenBy(t => t.Id)
            .Select(t => new TrackRow(
                t.Id, t.DeezerTrackId, t.Artist, t.Title, t.CoverHash, t.ReleaseYear, t.DeezerRank,
                t.PreviewStatus, t.PreviewCheckedAt, t.PreviewMissingSince, t.DisabledAt != null,
                t.Genres.OrderBy(g => g.Name).Select(g => g.Name).ToList(), t.Themes.OrderBy(x => x.Id).Select(x => x.Id).ToList(), t.AltTitles))
            // Deux collections (genres, thèmes) : sans AsSplitQuery, un seul SELECT multiplie genres par thèmes pour chaque morceau du pool.
            .AsSplitQuery()
            .ToListAsync(ct);

    public async Task<IReadOnlyList<YearCount>> ListPoolYearCountsAsync(CancellationToken ct) =>
        await db.Set<Track>().AsNoTracking().Where(t => t.DisabledAt == null && t.ReleaseYear != null)
            .GroupBy(t => t.ReleaseYear!.Value).Select(g => new YearCount(g.Key, g.Count())).ToListAsync(ct);

    public async Task<IReadOnlyList<ThemeItem>> ListThemesAsync(CancellationToken ct) =>
        await db.Set<Theme>().AsNoTracking()
            .OrderBy(t => t.Name)
            .Select(t => new ThemeItem(t.Id, t.Name, db.Set<Track>().Count(track => track.Themes.Any(x => x.Id == t.Id)), t.Icon))
            .ToListAsync(ct);

    public async Task<IReadOnlyList<CandidateItem>> ListCandidatesAsync(CancellationToken ct)
    {
        var rows = await db.Set<Candidate>().AsNoTracking()
            .OrderBy(c => c.Id)
            .Select(c => new
            {
                c.Id,
                c.DeezerTrackId,
                c.Priority,
                c.Status,
                c.Artist,
                c.Title,
                c.ReleaseYear,
                c.Rank,
                c.PreviewStatus,
                c.Source,
                c.ArtistFans,
                c.PlaylistCount,
                c.CreatedAt,
                c.YoutubeVideoId,
                c.YoutubeState,
                c.MusicBrainzRecordingId,
                c.MusicBrainzYear,
                c.MusicBrainzCountry,
                c.MusicBrainzIsCover,
                c.MusicBrainzIsLive,
                InCatalogue = db.Set<Track>().Any(t => t.DeezerTrackId == c.DeezerTrackId),
                IsDismissed = c.DismissedAt != null,
                AddRequestedAt = c.AddRequestedAt,
                InVote = c.VoteOpenedAt != null,
            })
            .ToListAsync(ct);
        var now = time.GetUtcNow();
        return
        [
            .. rows.Select(r => new CandidateItem(
                r.Id, r.DeezerTrackId, r.Priority, CandidateStatusName(r.Status), r.Artist, r.Title, r.ReleaseYear, r.Rank,
                TrackMapping.Name(r.PreviewStatus), r.InCatalogue, r.IsDismissed, Candidate.IsAddingAt(r.AddRequestedAt, now), CandidateSourceName(r.Source),
                InVote: r.InVote,
                ArtistFans: r.ArtistFans, PlaylistCount: r.PlaylistCount, AddedAt: r.CreatedAt,
                YoutubeVideoId: r.YoutubeVideoId, YoutubeState: ClipStateName(r.YoutubeState),
                MusicBrainz: r.MusicBrainzRecordingId is { } recordingId
                    ? new CandidateRecording(recordingId.ToString(), r.MusicBrainzYear, r.MusicBrainzCountry, r.MusicBrainzIsCover, r.MusicBrainzIsLive)
                    : null)),
        ];
    }

    public async Task<IReadOnlyList<CandidateBallot>> ListCandidateBallotsAsync(CancellationToken ct) =>
        await db.Set<CandidateVote>().AsNoTracking()
            .OrderBy(v => v.VotedAt).ThenBy(v => v.PlayerId)
            .Select(v => new CandidateBallot(v.CandidateId, v.PlayerId, v.Choice))
            .ToListAsync(ct);

    public Task<int> CountCandidatesWithoutFansAsync(CancellationToken ct) =>
        db.Set<Candidate>().CountAsync(c => c.Status == CandidateStatus.Ready && c.ArtistFans == null && c.DismissedAt == null, ct);

    public async Task<MusicBrainzCoverage> GetMusicBrainzCoverageAsync(CancellationToken ct)
    {
        // Comme le contrôle nocturne : sans les morceaux désactivés ; comme la reprise du sas : candidats lus et non écartés.
        var pool = db.Set<Track>().AsNoTracking().Where(t => t.DisabledAt == null);
        var candidates = db.Set<Candidate>().AsNoTracking().Where(c => c.Status == CandidateStatus.Ready && c.DismissedAt == null);
        var last = await pool.MaxAsync(t => t.MusicBrainzCheckedAt, ct);
        var lastCount = 0;
        if (last is { } at)
        {
            var day = new DateTimeOffset(at.UtcDateTime.Date, TimeSpan.Zero);
            lastCount = await pool.CountAsync(t => t.MusicBrainzCheckedAt >= day, ct);
        }

        var waiting = await pool.Where(t => t.MusicBrainzCheckedAt == null)
            .OrderBy(t => t.Artist).ThenBy(t => t.Title).ThenBy(t => t.Id)
            .Select(t => new UncheckedTrack(t.Id, t.Artist, t.Title, t.Isrc != null))
            .ToListAsync(ct);
        var total = await pool.CountAsync(ct);
        return new MusicBrainzCoverage(
            total, total - waiting.Count, await candidates.CountAsync(ct), await candidates.CountAsync(c => c.MusicBrainzCheckedAt != null, ct),
            last, lastCount, waiting);
    }

    public async Task<IReadOnlyList<TrackIdentity>> ListPoolIdentitiesAsync(CancellationToken ct) =>
        await db.Set<Track>().AsNoTracking()
            .Select(t => new TrackIdentity(t.Id, t.DeezerTrackId, t.Artist, t.Title, t.ReleaseYear, t.Isrc))
            .ToListAsync(ct);

    public async Task<IReadOnlyList<TrackIdentity>> ListSasIdentitiesAsync(CancellationToken ct) =>
        await db.Set<Candidate>().AsNoTracking()
            .Where(c => c.Status == CandidateStatus.Ready && c.DismissedAt == null && c.Artist != null && c.Title != null)
            .Select(c => new TrackIdentity(c.Id, c.DeezerTrackId, c.Artist!, c.Title!, c.ReleaseYear, c.Isrc))
            .ToListAsync(ct);

    public async Task<IReadOnlyList<PoolTrackArtist>> ListPoolTrackArtistsAsync(CancellationToken ct) =>
        await db.Set<Track>().AsNoTracking().Select(t => new PoolTrackArtist(t.Id, t.Artist)).ToListAsync(ct);

    public async Task<IReadOnlyDictionary<long, ProposalSummary>> SummarizeProposalsAsync(IReadOnlyCollection<long> deezerTrackIds, CancellationToken ct)
    {
        if (deezerTrackIds.Count == 0)
            return new Dictionary<long, ProposalSummary>();
        var rows = await db.Set<CandidateProposal>().AsNoTracking()
            .Where(p => deezerTrackIds.Contains(p.DeezerTrackId) && p.WithdrawnAt == null && p.Outcome != ProposalOutcome.NoAction)
            .Select(p => new { p.DeezerTrackId, p.PlayerId, p.ProposedAt, p.Id })
            .ToListAsync(ct);
        return rows.GroupBy(r => r.DeezerTrackId).ToDictionary(
            g => g.Key, g => new ProposalSummary(g.Count(), g.OrderBy(r => r.ProposedAt).ThenBy(r => r.Id).First().PlayerId));
    }

    public async Task<ContributorHistory> GetContributorHistoryAsync(Guid playerId, int limit, CancellationToken ct)
    {
        // Ni les envois annulés ni ceux restés sans suite : l'admin lit ce que le contributeur a vraiment fait entrer au sas.
        var proposals = db.Set<CandidateProposal>().AsNoTracking()
            .Where(p => p.PlayerId == playerId && p.WithdrawnAt == null && p.Outcome != ProposalOutcome.NoAction);
        var counts = await proposals.GroupBy(p => p.Outcome).Select(g => new { Outcome = g.Key, Count = g.Count() }).ToListAsync(ct);
        var recent = await proposals.OrderByDescending(p => p.ProposedAt).ThenByDescending(p => p.Id).Take(limit)
            .Select(p => new { p.DeezerTrackId, p.Artist, p.Title, p.ProposedAt, p.Outcome, p.DecidedAt })
            .ToListAsync(ct);
        var votes = db.Set<CandidateVoteHistory>().AsNoTracking().Where(v => v.PlayerId == playerId);
        var voted = await votes.CountAsync(ct);
        var recentVotes = await votes.OrderByDescending(v => v.VotedAt).ThenByDescending(v => v.Id).Take(limit)
            .Select(v => new { v.DeezerTrackId, v.Artist, v.Title, v.Choice, v.VotedAt, v.Outcome, v.DecidedAt })
            .ToListAsync(ct);
        int Of(ProposalOutcome outcome) => counts.FirstOrDefault(c => c.Outcome == outcome)?.Count ?? 0;
        return new ContributorHistory(
            Of(ProposalOutcome.Pending), Of(ProposalOutcome.Added), Of(ProposalOutcome.Dismissed),
            [.. recent.Select(r => new ProposalHistoryItem(r.DeezerTrackId, r.Artist, r.Title, r.ProposedAt, ProposalOutcomeName(r.Outcome), r.DecidedAt))],
            voted,
            [.. recentVotes.Select(v => new VoteHistoryItem(v.DeezerTrackId, v.Artist, v.Title, VoteChoices.Name(v.Choice)!, v.VotedAt, ProposalOutcomeName(v.Outcome), v.DecidedAt))]);
    }

    public Task<int> CountProposalsSinceAsync(DateTimeOffset since, CancellationToken ct) =>
        db.Set<CandidateProposal>().AsNoTracking().CountAsync(p => p.ProposedAt >= since && p.WithdrawnAt == null && p.Outcome != ProposalOutcome.NoAction, ct);

    // Un candidat votable : au vote, lu, avec un extrait, ni écarté, ni en cours d'ajout, ni déjà au pool (un candidat que l'admin a ajouté à la
    // main au pool par un autre chemin ne doit pas rester à voter). Une demande d'ajout vieille de plus de dix minutes est considérée perdue.
    private IQueryable<Candidate> Votable()
    {
        var cutoff = time.GetUtcNow() - Candidate.AddRequestTimeout;
        return db.Set<Candidate>().AsNoTracking().Where(c =>
            c.VoteOpenedAt != null && c.DismissedAt == null && c.Status == CandidateStatus.Ready && c.PreviewStatus == PreviewStatus.Available
            && (c.AddRequestedAt == null || c.AddRequestedAt <= cutoff)
            && !db.Set<Track>().Any(t => t.DeezerTrackId == c.DeezerTrackId));
    }

    public async Task<IReadOnlyList<VoteItem>> ListVotableAsync(Guid playerId, CancellationToken ct)
    {
        var rows = await Votable().OrderBy(c => c.VoteOpenedAt).ThenBy(c => c.Id)
            .Select(c => new
            {
                c.Id,
                c.Artist,
                c.Title,
                c.ReleaseYear,
                Choice = db.Set<CandidateVote>().Where(v => v.CandidateId == c.Id && v.PlayerId == playerId).Select(v => (VoteChoice?)v.Choice).FirstOrDefault(),
            })
            .ToListAsync(ct);
        return [.. rows.Select(r => new VoteItem(r.Id, r.Artist ?? string.Empty, r.Title ?? string.Empty, r.ReleaseYear, VoteChoices.Name(r.Choice)))];
    }

    public Task<int> CountToVoteAsync(Guid playerId, CancellationToken ct) =>
        Votable().CountAsync(c => !db.Set<CandidateVote>().Any(v => v.CandidateId == c.Id && v.PlayerId == playerId), ct);

    // Les places du plafond : seulement les morceaux que les contributeurs peuvent voter (un morceau resté au vote mais ajouté au pool ailleurs n'en prend pas).
    public Task<int> CountOpenVotesAsync(CancellationToken ct) => Votable().CountAsync(ct);

    private static string ProposalOutcomeName(ProposalOutcome outcome) => outcome switch
    {
        ProposalOutcome.Added => "added",
        ProposalOutcome.Dismissed => "dismissed",
        _ => "pending",
    };

    private static string CandidateSourceName(CandidateSource source) => source switch
    {
        CandidateSource.Suggestion => "suggestion",
        CandidateSource.Contributor => "contributor",
        _ => "manual",
    };

    private static string? ClipStateName(ClipState? state) => state switch
    {
        ClipState.Found => "found",
        ClipState.Ambiguous => "ambiguous",
        ClipState.Missing => "missing",
        ClipState.Cleared => "cleared",
        _ => null,
    };

    private static string CandidateStatusName(CandidateStatus status) => status switch
    {
        CandidateStatus.Ready => "ready",
        CandidateStatus.NotFound => "not_found",
        _ => "pending",
    };

    public async Task<CatalogueHealthResponse> GetHealthAsync(CancellationToken ct)
    {
        var active = db.Set<Track>().AsNoTracking().Where(t => t.DisabledAt == null);
        var missingPreview = await active.CountAsync(t => t.PreviewStatus == PreviewStatus.Missing, ct);
        var missingWaveform = await active.CountAsync(t => t.PreviewStatus == PreviewStatus.Available && t.Waveform == null, ct);
        return new CatalogueHealthResponse(missingPreview, missingWaveform);
    }
}

public sealed class EfTrackDirectory(InSecondsDbContext db, IOptionsMonitor<CatalogueOptions> options) : ITrackDirectory
{
    public async Task<IReadOnlyList<int>> ListPlayableIdsAsync(CancellationToken ct) =>
        await db.Set<Track>().AsNoTracking()
            .Where(t => t.DisabledAt == null && t.PreviewStatus == PreviewStatus.Available)
            .OrderBy(t => t.Id)
            .Select(t => t.Id)
            .ToListAsync(ct);

    public async Task<IReadOnlyDictionary<int, string>> ListThemesAsync(CancellationToken ct) =>
        await db.Set<Theme>().AsNoTracking().ToDictionaryAsync(t => t.Id, t => t.Name, ct);

    public async Task<IReadOnlyDictionary<int, string>> ListThemeIconsAsync(CancellationToken ct) =>
        await db.Set<Theme>().AsNoTracking().Where(t => t.Icon != null).ToDictionaryAsync(t => t.Id, t => t.Icon!, ct);

    public async Task<IReadOnlyDictionary<int, TrackInfo>> GetAsync(IReadOnlyCollection<int> trackIds, CancellationToken ct)
    {
        var ids = trackIds.ToArray();
        var tracks = await db.Set<Track>().AsNoTracking()
            .Where(t => ids.Contains(t.Id))
            .Select(t => new
            {
                t.Id,
                t.DeezerTrackId,
                t.Artist,
                t.Title,
                t.CoverHash,
                t.ReleaseYear,
                t.DeezerRank,
                t.ArtistCountry,
                t.AltTitles,
                ThemeIds = t.Themes.OrderBy(x => x.Id).Select(x => x.Id).ToList(),
                Genres = t.Genres.OrderBy(g => g.Name).Select(g => g.Name).ToList(),
            })
            // Mêmes deux collections que ListTracksAsync : une requête par collection (EF Core avertit sinon, MultipleCollectionIncludeWarning).
            .AsSplitQuery()
            .ToListAsync(ct);

        var catalogue = options.CurrentValue;
        return tracks.ToDictionary(
            t => t.Id,
            t => new TrackInfo(t.Id, t.DeezerTrackId, t.Artist, t.Title, TrackTitles.CleanDisplayTitle(t.Title), catalogue.CoverUrl(t.CoverHash), t.ReleaseYear, t.DeezerRank, t.Genres, t.ThemeIds, t.AltTitles, t.ArtistCountry));
    }
}
