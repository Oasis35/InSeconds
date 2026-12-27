using InSeconds.Api.Modules.Gameplay.Contracts;

namespace InSeconds.Api.Modules.Live.Domain;

/// <summary>Ce qu'un faux adversaire fera à un arrêt, tiré d'avance au départ du morceau. Ni compte, ni trajet : il n'est qu'une ligne parmi les autres joueurs.</summary>
/// <param name="Score">Ses points, au barème des vrais joueurs : il a sa place dans le classement du morceau.</param>
/// <param name="AnswerTime">Entre le départ du morceau et sa réponse, toujours avant la fin du temps ; tout le temps donné, s'il ne répond pas.</param>
public sealed record SimulatedPlayer(string Pseudo, bool ArtistCorrect, bool TitleCorrect, decimal ListenedSeconds, int Score, TimeSpan AnswerTime)
{
    /// <summary>Faux : il cherche jusqu'au bout et le temps s'écoule.</summary>
    public bool Answered { get; init; } = true;

    /// <summary>Sa réaction au morceau (<see cref="LiveReactions"/>) ; vide s'il n'en envoie pas.</summary>
    public string? Reaction { get; init; }

    internal LiveRider Rider => new(null, Pseudo);

    internal bool HasAnswered(LiveStop stop, DateTimeOffset now) => Answered && now - stop.StartsAt >= AnswerTime;

    /// <summary>Son résultat une fois l'heure de sa réponse passée, ou le morceau fermé sans l'attendre ; vide : il cherche encore.</summary>
    internal StopResult? ResultAt(LiveStop stop, DateTimeOffset now) =>
        stop.IsOpen && now - stop.StartsAt < AnswerTime ? null : new StopResult(stop.Number, ArtistCorrect, TitleCorrect, Score, ListenedSeconds, Answered, AnswerTime);
}

/// <summary>Les faux adversaires demandés par les réglages en vigueur.</summary>
/// <param name="Count">Combien, de 0 à <see cref="SimulatedCrowd.MaxCount"/> ; avec <paramref name="Fill"/>, le nombre de joueurs visé, vrais compris.</param>
/// <param name="SuccessPercent">La chance moyenne de trouver l'artiste, et celle de trouver le titre, tirées à part.</param>
/// <param name="Durations">Les paliers d'écoute du jeu.</param>
public sealed record CrowdSettings(int Count, int SuccessPercent, IReadOnlyList<decimal> Durations, IScoringPolicy Scoring, bool Fill = false);

/// <summary>Les faux adversaires du train : qui ils sont, et ce qu'ils font de chaque morceau.</summary>
public interface ISimulatedCrowd
{
    /// <summary>Ceux qui sont là en ce moment, connus avant même qu'un morceau parte ; vide : aucun.</summary>
    /// <param name="players">Les vrais joueurs du prochain morceau : quand les faux ne font que compléter, ils leur laissent la place.</param>
    IReadOnlyList<string> Names(int players);

    /// <summary>Ce qu'ils feront d'un morceau qui part.</summary>
    /// <param name="track">Le temps donné au morceau.</param>
    /// <param name="players">Les vrais joueurs de ce morceau.</param>
    /// <param name="foundRate">La part des vrais joueurs qui ont trouvé ce morceau (artiste ou titre) ; vide : trop peu l'ont entendu.</param>
    IReadOnlyList<SimulatedPlayer> Play(TimeSpan track, int players, double? foundRate);

    /// <summary>La partie précédente est oubliée : d'autres noms la prochaine fois.</summary>
    void Renew();
}

/// <summary>
/// De quoi essayer le live seul : des noms tirés d'une liste, stables tant que le jeu continue, chacun avec son caractère (moyen, fort ou faible autour
/// du niveau réglé). Qui trouve a peu écouté et répond vite ; qui ne trouve rien écoute plus, répond tard et laisse parfois filer le temps. **Pas protégé
/// contre les accès simultanés**, comme le train qui l'appelle.
/// </summary>
/// <param name="settings">Les réglages en vigueur, relus à chaque appel ; vide : aucun faux adversaire.</param>
public sealed class SimulatedCrowd(Func<CrowdSettings?> settings, Random random) : ISimulatedCrowd
{
    /// <summary>« (bot) » les distingue des vrais joueurs : un pseudo n'accepte pas de parenthèse.</summary>
    public const string Suffix = " (bot)";

    /// <summary>Le plus qu'on puisse en demander.</summary>
    public const int MaxCount = 6;

    /// <summary>À partir de tant d'écoutes par de vrais joueurs, un morceau dit sa difficulté : elle remplace le niveau réglé.</summary>
    public const int EnoughPlays = 10;

    /// <summary>Sur dix morceaux où il ne trouve rien, combien il laisse filer sans répondre.</summary>
    private const int TimeOutsInTen = 1;

    private static readonly string[] FirstNames =
        ["Nina", "Malo", "Jade", "Oscar", "Lina", "Tao", "Zélie", "Noé", "Iris", "Sacha", "Lou", "Milo", "Romy", "Elio", "Anouk", "Yanis", "Maya", "Nael"];

    /// <summary>Le caractère de chaque place : l'écart au niveau réglé, en part de la marge qu'il reste, et la lenteur à répondre.</summary>
    private static readonly (double Skill, double Pace)[] Characters =
        [(0, 1), (0.5, 0.7), (-0.5, 1.2), (0, 0.9), (0.5, 0.8), (-0.5, 1.1)];

    private string[] _cast = [];

    public IReadOnlyList<string> Names(int players) => settings() is { } current ? Cast(Wanted(current, players)) : [];

    public void Renew() => _cast = [];

    public IReadOnlyList<SimulatedPlayer> Play(TimeSpan track, int players, double? foundRate)
    {
        if (settings() is not { } current)
            return [];
        var durations = current.Durations.Order().ToList();
        // Artiste et titre sont tirés à part : la chance de chacun est celle qui fait trouver l'un ou l'autre aussi souvent que les vrais joueurs.
        var level = foundRate is { } rate ? 100 * (1 - Math.Sqrt(1 - Math.Clamp(rate, 0, 1))) : current.SuccessPercent;
        var cast = Cast(Wanted(current, players));
        if (cast.Count == 0)
            return [];
        // Les écarts sont recentrés sur ceux qui jouent : la moyenne reste le niveau réglé, quel que soit leur nombre.
        var mean = Characters.Take(cast.Count).Average(c => c.Skill);
        return [.. cast.Select((name, place) => Draw(name, (Characters[place].Skill - mean, Characters[place].Pace), level, current.Scoring, durations, track))];
    }

    private static int Wanted(CrowdSettings current, int players) => current.Fill ? current.Count - players : current.Count;

    private IReadOnlyList<string> Cast(int count)
    {
        if (_cast.Length == 0)
        {
            var names = (string[])FirstNames.Clone();
            random.Shuffle(names);
            _cast = [.. names.Take(MaxCount).Select(n => n + Suffix)];
        }

        return _cast[..Math.Clamp(count, 0, MaxCount)];
    }

    private SimulatedPlayer Draw(string name, (double Skill, double Pace) character, double level, IScoringPolicy scoring, IReadOnlyList<decimal> durations, TimeSpan track)
    {
        // Aux extrêmes (0 et 100 %), pas de marge : tous font pareil.
        var percent = level + (character.Skill * Math.Min(level, 100 - level));
        var artist = random.NextDouble() * 100 < percent;
        var title = random.NextDouble() * 100 < percent;
        var listened = Listened(durations, artist, title);
        var score = scoring.Score(new RoundOutcome(artist, title, listened));

        if (!artist && !title && random.Next(10) < TimeOutsInTen)
            return new SimulatedPlayer(name, false, false, listened, 0, track) { Answered = false };

        // Le temps d'écouter, puis de chercher et taper : bien plus court quand on sait.
        var search = artist && title ? 2 + (random.NextDouble() * 12 * character.Pace) : 5 + (random.NextDouble() * 18 * character.Pace);
        var answer = TimeSpan.FromSeconds((double)listened + search);
        var latest = track * 0.9;
        return new SimulatedPlayer(name, artist, title, listened, score, answer < latest ? answer : latest) { Reaction = Reaction(artist, title) };
    }

    /// <summary>Tout trouvé : plutôt les paliers courts ; rien : plutôt les longs ; un des deux : n'importe lequel.</summary>
    private decimal Listened(IReadOnlyList<decimal> durations, bool artist, bool title)
    {
        var weights = Enumerable.Range(0, durations.Count)
            .Select(rank => (artist, title) switch { (true, true) => durations.Count - rank, (false, false) => rank + 1, _ => 1 })
            .ToList();
        var pick = random.Next(weights.Sum());
        var index = 0;
        while (pick >= weights[index])
            pick -= weights[index++];
        return durations[index];
    }

    /// <summary>Un morceau sur trois environ : bravo ou coup de cœur quand il a trouvé, « dur » quand il n'a rien.</summary>
    private string? Reaction(bool artist, bool title)
    {
        if (random.Next(3) != 0)
            return null;
        if (artist && title)
            return random.Next(2) == 0 ? LiveReactions.Bravo : LiveReactions.Love;
        return artist || title ? null : LiveReactions.Hard;
    }
}
