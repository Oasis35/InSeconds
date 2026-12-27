using InSeconds.Api.Modules.Gameplay.Contracts;

namespace InSeconds.Api.Modules.Live.Domain;

/// <summary>Ce qu'un faux adversaire fera à un arrêt, tiré d'avance au départ du morceau. Ni compte, ni trajet : il n'est qu'une ligne parmi les autres joueurs.</summary>
/// <param name="Score">Ses points, au barème des vrais joueurs : il a sa place dans le classement du morceau.</param>
/// <param name="AnswerTime">Entre le départ du morceau et sa réponse, toujours avant la fin du temps.</param>
public sealed record SimulatedPlayer(string Pseudo, bool ArtistCorrect, bool TitleCorrect, decimal ListenedSeconds, int Score, TimeSpan AnswerTime)
{
    internal LiveRider Rider => new(null, Pseudo);

    /// <summary>Son résultat une fois l'heure de sa réponse passée, ou le morceau fermé sans l'attendre ; vide : il cherche encore.</summary>
    internal StopResult? ResultAt(LiveStop stop, DateTimeOffset now) =>
        stop.IsOpen && now - stop.StartsAt < AnswerTime ? null : new StopResult(stop.Number, ArtistCorrect, TitleCorrect, Score, ListenedSeconds, true, AnswerTime);
}

/// <summary>Tire les faux adversaires d'un morceau : de quoi essayer le live seul.</summary>
public static class SimulatedPlayers
{
    /// <summary>
    /// Leurs noms, dans l'ordre où on les prend. « (bot) » les distingue des vrais joueurs : un pseudo n'accepte pas de parenthèse.
    /// </summary>
    private static readonly string[] Names = ["Nina (bot)", "Malo (bot)", "Jade (bot)", "Oscar (bot)", "Lina (bot)", "Tao (bot)"];

    public static int MaxCount => Names.Length;

    /// <param name="successPercent">La chance de trouver l'artiste, et celle de trouver le titre, tirées à part.</param>
    /// <param name="durations">Les paliers d'écoute du jeu.</param>
    /// <param name="track">Le temps donné au morceau : ils répondent dans ses neuf premiers dixièmes.</param>
    public static IReadOnlyList<SimulatedPlayer> Draw(int count, int successPercent, IReadOnlyList<decimal> durations, IScoringPolicy scoring, TimeSpan track, Random random)
    {
        ArgumentNullException.ThrowIfNull(durations);
        ArgumentNullException.ThrowIfNull(scoring);
        ArgumentNullException.ThrowIfNull(random);

        return [.. Names.Take(count).Select(name =>
        {
            var listened = durations[random.Next(durations.Count)];
            // Le temps d'écouter, puis de 3 à 20 s pour chercher et taper.
            var answer = TimeSpan.FromSeconds((double)listened + 3 + random.NextDouble() * 17);
            var latest = track * 0.9;
            var outcome = new RoundOutcome(Found(), Found(), listened);
            return new SimulatedPlayer(name, outcome.ArtistCorrect, outcome.TitleCorrect, listened, scoring.Score(outcome), answer < latest ? answer : latest);
        })];

        bool Found() => random.Next(100) < successPercent;
    }
}
