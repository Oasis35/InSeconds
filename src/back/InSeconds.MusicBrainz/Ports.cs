namespace InSeconds.MusicBrainz;

/// <summary>Ce que MusicBrainz dit d'un code ISRC.</summary>
public abstract record RecordingLookup
{
    /// <summary>Ce qu'il sait des enregistrements qui portent ce code : au moins une des deux informations.</summary>
    /// <param name="Year">L'année de la plus ancienne sortie.</param>
    /// <param name="Country">Le pays de rattachement du premier artiste crédité (code ISO 3166-1 à deux lettres), pas forcément de naissance.</param>
    public sealed record Found(int? Year, string? Country = null) : RecordingLookup;

    /// <summary>Réponse déterminée : code inconnu, ou ni date ni pays connus.</summary>
    public sealed record NotFound : RecordingLookup;

    /// <summary>Pas de réponse (panne, délai, limite de débit) : on ne sait rien.</summary>
    public sealed record Unavailable : RecordingLookup;
}

public interface IRecordingLookup
{
    /// <summary>L'année de première sortie de l'enregistrement et le pays de son artiste. Au plus une requête par seconde part (règle de MusicBrainz).</summary>
    Task<RecordingLookup> LookupAsync(string isrc, CancellationToken ct);
}
