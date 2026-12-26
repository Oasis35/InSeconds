using InSeconds.Api.Modules.Catalogue.Contracts;

namespace InSeconds.Api.Modules.Live.Domain;

/// <summary>Le vote d'un joueur sur le morceau qu'il vient d'entendre : le revoir encore, ou moins souvent.</summary>
public static class LiveVotes
{
    public const string More = "more";
    public const string Less = "less";

    public static IReadOnlyList<string> All { get; } = [More, Less];
}

/// <summary>Un vote posé ou changé, à reporter sur les compteurs du morceau.</summary>
/// <param name="Previous">Le vote qu'il remplace ; vide au premier.</param>
public sealed record VoteChange(int TrackId, string? Previous, string Next)
{
    public int MoreDelta => Delta(LiveVotes.More);

    public int LessDelta => Delta(LiveVotes.Less);

    private int Delta(string vote) => (Next == vote ? 1 : 0) - (Previous == vote ? 1 : 0);
}

/// <summary>Le poids d'un morceau dans le tirage du live, selon son vote.</summary>
public static class LiveOdds
{
    /// <summary>Même très mal noté, un morceau garde cette part de ses chances : le vote n'en retire jamais aucun.</summary>
    public const double Floor = 0.2;

    /// <summary>Un seul avis pèse peu : ces votes neutres s'ajoutent à chaque morceau.</summary>
    private const double Neutral = 2;

    /// <summary>1 sans vote, ou avec au moins autant d'« Encore » que de « Moins souvent » ; sinon de moins en moins, jusqu'au plancher.</summary>
    public static double Weight(TrackFeedback feedback)
    {
        ArgumentNullException.ThrowIfNull(feedback);
        var excess = Math.Max(0, feedback.Less - feedback.More);
        return 1 - ((1 - Floor) * excess / (feedback.Less + feedback.More + Neutral));
    }

    /// <summary>
    /// Ces morceaux au hasard, les mal notés plutôt vers la fin : un tirage pondéré sans remise (chacun reçoit <c>-ln(u) / poids</c>, le plus petit
    /// d'abord). Sans aucun vote, un simple mélange.
    /// </summary>
    public static IReadOnlyList<int> Order(IEnumerable<int> trackIds, IReadOnlyDictionary<int, TrackFeedback> feedback, Random random)
    {
        ArgumentNullException.ThrowIfNull(feedback);
        ArgumentNullException.ThrowIfNull(random);
        return [.. trackIds.OrderBy(id => -Math.Log(1 - random.NextDouble()) / Weight(feedback.GetValueOrDefault(id, TrackFeedback.None)))];
    }
}

/// <summary>Les compteurs d'un morceau : jamais qui a voté.</summary>
public sealed class TrackVotes
{
    public int TrackId { get; private init; }

    public int More { get; private init; }

    public int Less { get; private init; }
}

/// <summary>Les votes du live en base, la seule chose qu'il y garde.</summary>
public interface ILiveVoteStore : ITrackFeedback
{
    /// <summary>Reporte un vote sur les compteurs, en une instruction qui part tout de suite : deux votes en même temps s'ajoutent.</summary>
    Task ApplyAsync(VoteChange change, CancellationToken ct);
}
