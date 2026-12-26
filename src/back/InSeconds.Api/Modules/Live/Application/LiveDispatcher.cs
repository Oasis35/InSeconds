using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Gameplay.Contracts;
using InSeconds.Api.Modules.Live.Domain;

namespace InSeconds.Api.Modules.Live.Application;

/// <summary>
/// Lance la préparation du morceau du prochain départ, **à part de la demande du joueur** : elle sert à tout le train, donc ni son résultat ni sa réponse
/// n'attendent Deezer, et un téléphone qui coupe n'annule rien pour les autres.
/// </summary>
public sealed class LiveDispatcher
{
    /// <summary>Au-delà, la préparation est abandonnée et le train réessaie.</summary>
    public static readonly TimeSpan Timeout = TimeSpan.FromSeconds(15);

    private readonly LiveStation station;
    private readonly IServiceScopeFactory scopes;
    private readonly IHostApplicationLifetime lifetime;
    private readonly ILogger<LiveDispatcher> logger;

    public LiveDispatcher(LiveStation station, IServiceScopeFactory scopes, IHostApplicationLifetime lifetime, ILogger<LiveDispatcher> logger)
    {
        (this.station, this.scopes, this.lifetime, this.logger) = (station, scopes, lifetime, logger);
        // En direct, aucun téléphone ne vient réclamer le morceau suivant : le train qui bouge suffit.
        station.Moved += _ => PrepareNext();
    }

    /// <summary>La dernière préparation lancée (les tests l'attendent).</summary>
    public Task Preparation { get; private set; } = Task.CompletedTask;

    /// <summary>Prépare le prochain morceau si le train en attend un et que personne ne s'en charge déjà. Rend la main tout de suite.</summary>
    public void PrepareNext()
    {
        if (!station.TryBeginPreparation())
            return;
        // Sans le contexte de la demande : sa trace, son joueur et son annulation ne sont pas ceux de la préparation.
        using (ExecutionContext.SuppressFlow())
            Preparation = Task.Run(PrepareAsync);
    }

    private async Task PrepareAsync()
    {
        LiveTrack? track = null;
        try
        {
            using var stop = CancellationTokenSource.CreateLinkedTokenSource(lifetime.ApplicationStopping);
            stop.CancelAfter(Timeout);
            await using var scope = scopes.CreateAsyncScope();
            track = await scope.ServiceProvider.GetRequiredService<LiveDraw>().DrawAsync(stop.Token);
        }
        catch (OperationCanceledException)
        {
            LiveLog.PreparationTimedOut(logger);
        }
        // Personne n'attend cette tâche : son erreur se lit dans les journaux, et le train réessaie.
        catch (Exception exception)
        {
            LiveLog.PreparationCrashed(logger, exception);
        }
        finally
        {
            station.Load(track);
        }
    }
}

/// <summary>
/// Le tirage d'un morceau du live : au hasard dans le pool, jamais un morceau d'un défi en cours (on ne révèle pas le Défi du jour, piège 31), et son
/// extrait demandé à ce moment-là seulement (piège 14).
/// </summary>
public sealed class LiveDraw(
    LiveStation station, ITrackDirectory directory, ITrackPoolUsage usage, ITrackPreviews previews, ITrackWaveforms waveforms, ISeededShuffle shuffle,
    ILogger<LiveDraw> logger)
{
    /// <summary>Sans extrait chez Deezer, on passe au morceau suivant ; après ce nombre d'essais, le train attend un peu.</summary>
    public const int MaxAttempts = 3;

    /// <summary>Les candidats dont on vérifie l'usage, plutôt que tout le pool à chaque morceau (un défi en cours en compte bien moins).</summary>
    private const int CandidateBatch = 20;

    public async Task<LiveTrack?> DrawAsync(CancellationToken ct)
    {
        var candidates = await CandidatesAsync(ct);
        var infos = await directory.GetAsync(candidates, ct);
        var tried = candidates.Where(infos.ContainsKey).Take(MaxAttempts).ToList();
        foreach (var id in tried)
        {
            var info = infos[id];
            var preview = await previews.GetAsync(info, ct);
            if (preview is { Availability: PreviewAvailability.Available, Url: { } url })
            {
                var shape = (await waveforms.GetAsync([id], ct)).GetValueOrDefault(id);
                return new LiveTrack(id, info.DeezerTrackId, new TrackNames(info.Artist, info.Title, info.AltTitles), info.DisplayTitle, info.CoverUrl, url, shape);
            }

            // Seul « pas d'extrait » dit quelque chose du morceau ; une panne de Deezer, rien (piège 16).
            if (preview.Availability == PreviewAvailability.Missing)
                station.Visit((train, _) => { train.Exclude(id); return true; });
        }

        LiveLog.PreparationFailed(logger, tried.Count);
        return null;
    }

    /// <summary>Quelques morceaux jouables au hasard, sans ceux mis de côté ni ceux d'un défi en cours. Plus aucun : le pool a fait le tour, tout peut repasser.</summary>
    private async Task<IReadOnlyList<int>> CandidatesAsync(CancellationToken ct)
    {
        var playable = await directory.ListPlayableIdsAsync(ct);
        var setAside = station.Visit((train, _) => train.SetAside.ToHashSet());
        var fresh = await PickAsync(playable.Where(id => !setAside.Contains(id)), ct);
        if (fresh.Count > 0 || setAside.Count == 0)
            return fresh;

        station.Visit((train, _) => { train.StartNewRound(); return true; });
        return await PickAsync(playable, ct);
    }

    private async Task<IReadOnlyList<int>> PickAsync(IEnumerable<int> ids, CancellationToken ct)
    {
        var batch = shuffle.Shuffle(ids, Random.Shared.Next()).Take(CandidateBatch).ToList();
        var used = await usage.GetAsync(batch, ct);
        return [.. batch.Where(id => used.GetValueOrDefault(id) is not { InCurrentChallenge: true })];
    }
}
