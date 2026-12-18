namespace InSeconds.Api.Modules.Daily.Domain;

/// <summary>Comment un défi a été généré (colonne <c>origin</c>, vide pour les plus anciens défis, d'origine inconnue).</summary>
public enum ChallengeOrigin : short
{
    /// <summary>La tâche de minuit.</summary>
    Nightly = 1,

    /// <summary>Le secours : un joueur arrive alors que la tâche de minuit n'a rien généré.</summary>
    OnTheFly = 2,

    /// <summary>Généré ou refait par l'admin (<c>/api/admin/daily/today/*</c>), ou par <c>/api/e2e/generate-today</c> (hôte de test). La valeur reste : elle est stockée dans des défis existants.</summary>
    Admin = 3,
}

/// <summary>
/// Le défi d'un jour : les mêmes morceaux, dans le même ordre, pour tous les joueurs. Un jour,
/// un seul défi (index unique sur la date). La graine du tirage est le numéro du jour : le défi se retrouve à
/// l'identique si on le regénère à partir du même pool.
/// </summary>
public sealed class DailyChallenge
{
    private readonly List<ChallengeTrack> _tracks = [];

    private DailyChallenge()
    {
    }

    /// <summary>Attribué dès l'ajout (séquence), pour figurer dans le compte rendu avant l'enregistrement.</summary>
    public int Id { get; private set; }

    public DateOnly Date { get; private set; }

    public int Seed { get; private set; }

    /// <summary>Vide pour les plus anciens défis, d'origine inconnue.</summary>
    public ChallengeOrigin? Origin { get; private set; }

    // Les règles figées à la génération (colonnes toutes vides ou toutes pleines) : voir ChallengeRulesSnapshot.
    public short? RetryScorePercent { get; private set; }

    public short? HintsPerChallenge { get; private set; }

    public decimal[]? HintUnlockSeconds { get; private set; }

    /// <summary>Les règles figées de ce défi ; vide pour un défi d'avant leur ajout (les réglages en vigueur s'appliquent alors).</summary>
    public ChallengeRulesSnapshot? Rules =>
        RetryScorePercent is { } retry && HintsPerChallenge is { } hints && HintUnlockSeconds is { } unlocks ? new(retry, hints, unlocks) : null;

    /// <summary>Les morceaux, par position (de 1 à N).</summary>
    public IReadOnlyList<ChallengeTrack> Tracks => _tracks;

    /// <summary>La graine d'un jour : son numéro, pour que tout le monde joue le même défi.</summary>
    public static int SeedOf(DateOnly day) => day.DayNumber;

    public static DailyChallenge Create(DateOnly date, ChallengeOrigin origin, IReadOnlyList<int> trackIds, ChallengeRulesSnapshot? rules = null)
    {
        if (trackIds.Count == 0)
            throw new ArgumentException("Un défi a au moins un morceau.", nameof(trackIds));
        if (trackIds.Distinct().Count() != trackIds.Count)
            throw new ArgumentException("Un morceau ne figure qu'une fois dans un défi.", nameof(trackIds));

        var challenge = new DailyChallenge { Date = date, Seed = SeedOf(date), Origin = origin };
        challenge.FreezeRules(rules);
        for (var i = 0; i < trackIds.Count; i++)
            challenge._tracks.Add(new ChallengeTrack((short)(i + 1), trackIds[i]));
        return challenge;
    }

    /// <summary>
    /// Met un autre morceau à cette position (réparation par l'admin, **avant** que personne ne l'ait joué : la règle est dans
    /// <see cref="ChallengeRepairPolicy"/>). Le défi garde son identifiant, sa date et sa graine ; son origine devient « admin ».
    /// </summary>
    public void ReplaceTrack(int position, int newTrackId)
    {
        var track = _tracks.FirstOrDefault(t => t.Position == position)
            ?? throw new ArgumentOutOfRangeException(nameof(position), "Ce défi n'a pas de morceau à cette position.");
        if (_tracks.Any(t => t.TrackId == newTrackId))
            throw new ArgumentException("Un morceau ne figure qu'une fois dans un défi.", nameof(newTrackId));
        track.Reassign(newTrackId);
        Origin = ChallengeOrigin.Admin;
    }

    /// <summary>
    /// Refait tout le défi avec ces morceaux (réparation par l'admin, **avant** que personne n'ait joué). Le défi garde son identifiant, sa date
    /// et sa graine ; le nombre de morceaux suit le tirage. Les règles se refont avec lui (personne n'a joué : rien ne change sous une partie).
    /// </summary>
    public void ReplaceAllTracks(IReadOnlyList<int> trackIds, ChallengeRulesSnapshot rules)
    {
        ArgumentNullException.ThrowIfNull(rules);
        if (trackIds.Count == 0)
            throw new ArgumentException("Un défi a au moins un morceau.", nameof(trackIds));
        if (trackIds.Distinct().Count() != trackIds.Count)
            throw new ArgumentException("Un morceau ne figure qu'une fois dans un défi.", nameof(trackIds));

        _tracks.RemoveAll(t => t.Position > trackIds.Count);
        for (var i = 0; i < _tracks.Count; i++)
            _tracks[i].Reassign(trackIds[i]);
        for (var i = _tracks.Count; i < trackIds.Count; i++)
            _tracks.Add(new ChallengeTrack((short)(i + 1), trackIds[i]));
        Origin = ChallengeOrigin.Admin;
        FreezeRules(rules);
    }

    private void FreezeRules(ChallengeRulesSnapshot? rules)
    {
        RetryScorePercent = (short?)rules?.RetryScorePercent;
        HintsPerChallenge = (short?)rules?.HintsPerChallenge;
        HintUnlockSeconds = rules is null ? null : [.. rules.HintUnlockSeconds];
    }
}

/// <summary>Un morceau d'un défi, à sa position. Il désigne le morceau par son identifiant, sans le connaître (Catalogue).</summary>
public sealed class ChallengeTrack
{
    private ChallengeTrack()
    {
    }

    internal ChallengeTrack(short position, int trackId)
    {
        Position = position;
        TrackId = trackId;
    }

    internal void Reassign(int trackId) => TrackId = trackId;

    public int ChallengeId { get; private set; }

    public short Position { get; private set; }

    public int TrackId { get; private set; }
}
