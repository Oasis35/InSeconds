using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Gameplay.Contracts;
using InSeconds.Api.Modules.Live.Domain;

namespace InSeconds.Api.Modules.Live.Application;

/// <summary>
/// Prépare le morceau du prochain départ : un tirage au hasard dans le pool, jamais un morceau d'un défi en cours (on ne révèle pas le Défi du jour,
/// piège 31), et son extrait demandé à ce moment-là seulement (piège 14).
/// </summary>
public sealed class LiveDispatcher(
    LiveStation station, ITrackDirectory directory, ITrackPoolUsage usage, ITrackPreviews previews, ITrackWaveforms waveforms, ISeededShuffle shuffle,
    ILogger<LiveDispatcher> logger)
{
    /// <summary>Sans extrait chez Deezer, on passe au morceau suivant ; après ce nombre d'essais, le train attend un peu.</summary>
    public const int MaxAttempts = 3;

    /// <summary>Les candidats dont on vérifie l'usage, plutôt que tout le pool à chaque morceau.</summary>
    private const int CandidateBatch = 20;

    /// <summary>Prépare le prochain morceau si le train en attend un et que personne d'autre ne s'en charge déjà.</summary>
    public async Task PrepareNextAsync(CancellationToken ct)
    {
        if (!station.TryBeginPreparation())
            return;

        LiveTrack? track = null;
        try
        {
            track = await DrawAsync(ct);
        }
        finally
        {
            // Même sur une erreur ou une demande abandonnée : sinon plus personne ne préparerait jamais de morceau.
            station.Load(track);
        }
    }

    private async Task<LiveTrack?> DrawAsync(CancellationToken ct)
    {
        var candidates = await CandidatesAsync(ct);
        var infos = await directory.GetAsync(candidates, ct);
        var attempts = 0;
        foreach (var id in candidates)
        {
            if (!infos.TryGetValue(id, out var info))
                continue;
            if (attempts++ == MaxAttempts)
                break;
            var preview = await previews.GetAsync(info, ct);
            if (preview is not { Availability: PreviewAvailability.Available, Url: { } url })
                continue;
            var shape = (await waveforms.GetAsync([id], ct)).GetValueOrDefault(id);
            return new LiveTrack(id, info.DeezerTrackId, new TrackNames(info.Artist, info.Title, info.AltTitles), info.DisplayTitle, info.CoverUrl, url, shape);
        }

        LiveLog.PreparationFailed(logger, Math.Min(attempts, MaxAttempts));
        return null;
    }

    /// <summary>Quelques morceaux jouables au hasard, sans ceux déjà partis ni ceux d'un défi en cours.</summary>
    private async Task<IReadOnlyList<int>> CandidatesAsync(CancellationToken ct)
    {
        var playable = await directory.ListPlayableIdsAsync(ct);
        var played = station.Played();
        var fresh = playable.Where(id => !played.Contains(id)).ToList();
        if (fresh.Count == 0)
        {
            station.ForgetPlayed();
            fresh = [.. playable];
        }

        var batch = shuffle.Shuffle(fresh, Random.Shared.Next()).Take(CandidateBatch).ToList();
        var used = await usage.GetAsync(batch, ct);
        return [.. batch.Where(id => used.GetValueOrDefault(id) is not { InCurrentChallenge: true })];
    }
}
