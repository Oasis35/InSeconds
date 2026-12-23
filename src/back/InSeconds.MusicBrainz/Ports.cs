namespace InSeconds.MusicBrainz;

/// <summary>Ce que MusicBrainz dit d'un code ISRC.</summary>
public abstract record RecordingLookup
{
    /// <summary>L'année de la plus ancienne sortie parmi les enregistrements qui portent ce code.</summary>
    public sealed record Found(int Year) : RecordingLookup;

    /// <summary>Réponse déterminée : code inconnu, ou aucune date connue.</summary>
    public sealed record NotFound : RecordingLookup;

    /// <summary>Pas de réponse (panne, délai, limite de débit) : on ne sait rien.</summary>
    public sealed record Unavailable : RecordingLookup;
}

public interface IRecordingLookup
{
    /// <summary>L'année de première sortie de l'enregistrement. Au plus une requête par seconde part (règle de MusicBrainz).</summary>
    Task<RecordingLookup> LookupAsync(string isrc, CancellationToken ct);
}
