namespace InSeconds.Api.Modules.Live.Application;

/// <summary>Ce qu'un morceau a donné au live, pour l'admin : des totaux, jamais qui.</summary>
public sealed record LiveTrackCount(int TrackId, int Count, int Total);

/// <summary>Les morceaux à regarder de près, lus dans les totaux par morceau.</summary>
public interface ILiveTrackQueries
{
    /// <summary>Les morceaux les moins trouvés (artiste ou titre) : <c>Count</c> écoutes ratées sur <c>Total</c>, la plus grande part de ratés d'abord ; jamais sous <paramref name="atLeast"/> écoutes.</summary>
    Task<IReadOnlyList<LiveTrackCount>> ListMostMissedAsync(int atLeast, int limit, CancellationToken ct);

    /// <summary>Les morceaux qui ont plus de votes « moins souvent » que « encore » : <c>Count</c> votes « moins souvent » sur <c>Total</c>, le plus grand écart d'abord.</summary>
    Task<IReadOnlyList<LiveTrackCount>> ListLeastLikedAsync(int limit, CancellationToken ct);
}
