using Microsoft.AspNetCore.SignalR;

namespace InSeconds.Api.Modules.Live.Application;

/// <summary>
/// Quand le train change, envoie son état à chaque joueur à bord qui donne signe de vie, composé pour lui : son résultat, et les autres seulement quand
/// il peut les voir, comme par la route (piège 31). Un envoi perdu ne compte pas : le téléphone relit l'état de toute façon.
/// </summary>
public sealed class LiveBroadcaster(LiveStation station, LiveDispatcher dispatcher, LiveRules rules, LiveFriends friends, IHubContext<LiveHub> hub, ILogger<LiveBroadcaster> logger) : IHostedService
{
    public Task StartAsync(CancellationToken cancellationToken)
    {
        station.Moved += OnMoved;
        // En direct, aucun téléphone ne vient réclamer le morceau suivant : le train qui bouge suffit.
        station.Moved += PrepareNext;
        return Task.CompletedTask;
    }

    public Task StopAsync(CancellationToken cancellationToken)
    {
        station.Moved -= OnMoved;
        station.Moved -= PrepareNext;
        return Task.CompletedTask;
    }

    private void PrepareNext(bool changed) => dispatcher.PrepareNext();

    private void OnMoved(bool changed)
    {
        if (!changed || !rules.PushEnabled)
            return;
        // Rien ne doit remonter : ce signal vient d'une demande, ou du réveil du train, où une erreur arrêterait l'API.
        try
        {
            var states = station.Read((train, now, timings) => train.PresentPlayers(now, timings)
                .Select(id => (Player: id.ToString(), State: LiveStateReader.Compose(train, id, now, timings, rules, friends.Of(id), true, station.NextSequence())))
                .ToList());
            // Personne n'attend l'envoi : ni la demande qui a changé le train, ni son réveil.
            _ = SendAsync(states);
        }
        catch (Exception exception)
        {
            LiveLog.PushFailed(logger, exception);
        }
    }

    private async Task SendAsync(List<(string Player, LiveStateResponse State)> states)
    {
        try
        {
            await Task.WhenAll(states.Select(s => hub.Clients.User(s.Player).SendAsync(LiveHub.StateMessage, s.State)));
        }
        catch (Exception exception)
        {
            LiveLog.PushFailed(logger, exception);
        }
    }
}
