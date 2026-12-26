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

/// <summary>Les compteurs d'un morceau : jamais qui a voté.</summary>
public sealed class TrackVotes
{
    public int TrackId { get; private init; }

    public int More { get; private init; }

    public int Less { get; private init; }
}

/// <summary>Les votes du live en base, la seule chose qu'il y garde.</summary>
public interface ILiveVoteStore
{
    /// <summary>Les votes par morceau ; un morceau sans vote n'y est pas.</summary>
    Task<IReadOnlyDictionary<int, TrackFeedback>> ListAsync(CancellationToken ct);

    /// <summary>Reporte un vote sur les compteurs, en une instruction qui part tout de suite : deux votes en même temps s'ajoutent, dans n'importe quel ordre.</summary>
    Task ApplyAsync(VoteChange change, CancellationToken ct);
}
