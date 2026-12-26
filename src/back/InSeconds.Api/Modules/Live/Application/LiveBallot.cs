using InSeconds.Api.Modules.Live.Domain;
using InSeconds.Api.Modules.Players.Contracts;

namespace InSeconds.Api.Modules.Live.Application;

/// <summary>Le vote d'un joueur : noté dans le train sous son verrou (un seul par morceau), puis reporté en base sur les compteurs du morceau, hors du verrou.</summary>
public sealed class LiveBallot(LiveGate gate, LiveStation station, LiveRules rules, ILiveVoteStore votes, ICurrentPlayer current)
{
    public async Task<LiveTurn> VoteAsync(int stopNumber, string vote, CancellationToken ct)
    {
        VoteChange? change = null;
        var turn = await gate.EnterAsync((train, playerId, _) =>
        {
            (var refusal, change) = train.Vote(playerId, stopNumber, vote, rules.RevealTogether);
            return refusal;
        }, ct);
        if (change is null)
            return turn;
        try
        {
            // Un téléphone qui coupe n'annule pas un vote déjà posé : annulé après l'écriture, il se compterait deux fois.
            await votes.ApplyAsync(change, CancellationToken.None);
        }
        catch
        {
            // Pas compté : le bouton ne reste pas allumé, le joueur peut revoter.
            station.Visit((train, _) => { train.UndoVote(current.PlayerId!.Value, stopNumber, change); return true; });
            throw;
        }

        return turn;
    }
}
