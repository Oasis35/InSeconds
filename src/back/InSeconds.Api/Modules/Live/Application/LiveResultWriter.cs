using System.Threading.Channels;
using InSeconds.Api.Modules.Live.Domain;

namespace InSeconds.Api.Modules.Live.Application;

/// <summary>
/// Les morceaux joués en attente d'être écrits. Le train les y pose sous son verrou (jamais d'appel à la base là), <see cref="LiveResultWriter"/> les écrit.
/// </summary>
public sealed class LiveResultQueue
{
    private readonly Channel<PlayedTrack> _channel = Channel.CreateUnbounded<PlayedTrack>(new UnboundedChannelOptions { SingleReader = true });

    public void Add(IEnumerable<PlayedTrack> played)
    {
        ArgumentNullException.ThrowIfNull(played);
        foreach (var track in played)
            _channel.Writer.TryWrite(track);
    }

    /// <summary>Plus rien n'arrive : ce qui attend s'écrit encore.</summary>
    public void Complete() => _channel.Writer.TryComplete();

    public IAsyncEnumerable<PlayedTrack> ReadAllAsync() => _channel.Reader.ReadAllAsync(CancellationToken.None);
}

/// <summary>Écrit en base les morceaux joués, un par un et dans l'ordre. Une écriture en échec se journalise et la partie continue : elle ne dépend pas de la base.</summary>
public sealed class LiveResultWriter(LiveResultQueue queue, IServiceScopeFactory scopes, ILogger<LiveResultWriter> logger) : BackgroundService
{
    /// <summary>À l'arrêt de l'API (redéploiement), ce qui attend encore s'écrit avant de partir.</summary>
    public override async Task StopAsync(CancellationToken cancellationToken)
    {
        queue.Complete();
        if (ExecuteTask is { } writing)
            await writing.WaitAsync(cancellationToken).ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);
        await base.StopAsync(cancellationToken);
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var played in queue.ReadAllAsync())
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                await scope.ServiceProvider.GetRequiredService<ILiveResultStore>().SaveAsync(played, CancellationToken.None);
            }
            catch (Exception exception)
            {
                LiveLog.ResultNotSaved(logger, exception);
            }
        }
    }
}
