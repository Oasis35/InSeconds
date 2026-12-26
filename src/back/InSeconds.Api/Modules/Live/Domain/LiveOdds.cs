using InSeconds.Api.Modules.Catalogue.Contracts;

namespace InSeconds.Api.Modules.Live.Domain;

/// <summary>
/// Ce que le vote change au tirage du live. Un morceau passe une fois par tour du pool : le rendre plus rare, c'est donc lui faire sauter des tours.
/// </summary>
public static class LiveOdds
{
    /// <summary>Même très mal noté, un morceau passe encore à cette part des tours : le vote n'en retire jamais aucun.</summary>
    public const double Floor = 0.2;

    /// <summary>Un seul avis pèse peu : ces votes neutres s'ajoutent à chaque morceau.</summary>
    private const double Neutral = 2;

    /// <summary>La part des tours où il passe : 1 sans vote, ou avec au moins autant d'« Encore » que de « Moins souvent » ; sinon de moins en moins, jusqu'au plancher.</summary>
    public static double Weight(TrackFeedback feedback)
    {
        ArgumentNullException.ThrowIfNull(feedback);
        var excess = Math.Max(0, feedback.Less - feedback.More);
        return 1 - ((1 - Floor) * excess / (feedback.Less + feedback.More + Neutral));
    }

    /// <summary>Les morceaux qui sautent le tour qui commence, tirés au sort selon leur vote. Sans aucun vote, personne.</summary>
    public static IReadOnlyList<int> SkippingRound(IReadOnlyDictionary<int, TrackFeedback> feedback, Random random)
    {
        ArgumentNullException.ThrowIfNull(feedback);
        ArgumentNullException.ThrowIfNull(random);
        return [.. feedback.Where(f => random.NextDouble() >= Weight(f.Value)).Select(f => f.Key)];
    }
}
