using InSeconds.Api.Modules.Catalogue.Contracts;

namespace InSeconds.Api.Modules.Catalogue.Domain;

public enum SubstitutionStatus : short
{
    Active = 0,
    Rejected = 1,
}

/// <summary>Ce que l'admin a décidé d'un remplacement actif : rien, « c'est bon » (relu, verrouillé) ou un remplaçant choisi à la main (verrouillé aussi). Le moteur ne réécrit ni ne purge une ligne décidée (piège 61).</summary>
public enum SubstitutionDecision : short
{
    Unreviewed = 0,
    Confirmed = 1,
    Chosen = 2,
}

/// <summary>
/// Le remplacement d'un titre Deezer sans extrait par une version jouable (<c>catalogue.deezer_substitutions</c>). Ids et métadonnées seulement :
/// ni audio, ni pochette, ni adresse d'extrait (piège 47), aucun joueur. Un couple refusé reste en base, refusé : il n'est jamais reproposé.
/// </summary>
public sealed class DeezerSubstitution
{
    public const int MaxTextLength = 300;
    public const int IsrcLength = 12;
    public const int MaxReasonsLength = 120;

    private DeezerSubstitution()
    {
    }

    public static DeezerSubstitution Create(
        long originalId, string originalArtist, string originalTitle, int? originalDuration,
        long replacementId, string replacementArtist, string replacementTitle, long? replacementAlbumId, int? replacementDuration,
        string? isrc, SubstitutionKind kind, SubstitutionOrigin origin, DateTimeOffset now, int? foundBy = null, string? matchReasons = null) => new()
        {
            OriginalDeezerTrackId = originalId,
            OriginalArtist = Cut(originalArtist),
            OriginalTitle = Cut(originalTitle),
            OriginalDurationSeconds = originalDuration,
            ReplacementDeezerTrackId = replacementId,
            ReplacementArtist = Cut(replacementArtist),
            ReplacementTitle = Cut(replacementTitle),
            ReplacementAlbumId = replacementAlbumId,
            ReplacementDurationSeconds = replacementDuration,
            Isrc = isrc is { Length: IsrcLength } ? isrc : null,
            Kind = kind,
            Origin = origin,
            Status = SubstitutionStatus.Active,
            Decision = SubstitutionDecision.Unreviewed,
            FoundBy = foundBy is >= 1 and <= 3 ? (short)foundBy : null,
            MatchReasons = matchReasons is { Length: <= MaxReasonsLength } ? matchReasons : null,
            CreatedAt = now,
            LastReadAt = now,
        };

    public long Id { get; private set; }

    public long OriginalDeezerTrackId { get; private set; }

    public string OriginalArtist { get; private set; } = null!;

    public string OriginalTitle { get; private set; } = null!;

    public int? OriginalDurationSeconds { get; private set; }

    public long ReplacementDeezerTrackId { get; private set; }

    public string ReplacementArtist { get; private set; } = null!;

    public string ReplacementTitle { get; private set; } = null!;

    /// <summary>L'album du remplaçant : c'est lui qui porte ce que le joueur voit après sa réponse (piège 31 : jamais avant).</summary>
    public long? ReplacementAlbumId { get; private set; }

    public int? ReplacementDurationSeconds { get; private set; }

    /// <summary>L'ISRC trouvé (12 caractères) : celui du remplaçant pour un même enregistrement, vide pour une version proche.</summary>
    public string? Isrc { get; private set; }

    public SubstitutionKind Kind { get; private set; }

    public SubstitutionOrigin Origin { get; private set; }

    public SubstitutionStatus Status { get; private set; }

    /// <summary>Relu ou choisi par l'admin : une ligne décidée est verrouillée (jamais purgée, jamais réécrite par le moteur, piège 61).</summary>
    public SubstitutionDecision Decision { get; private set; }

    /// <summary>L'étape qui a trouvé le remplaçant : 1 ISRC, 2 recherche par champs, 3 texte libre ; vide pour une ligne d'avant ce relevé ou choisie à la main.</summary>
    public short? FoundBy { get; private set; }

    /// <summary>Pourquoi le remplaçant n'est pas un titre identique, relevé quand le moteur l'a trouvé (codes séparés par des virgules, vide : identique) ; <c>null</c> pour une ligne d'avant ce relevé.</summary>
    public string? MatchReasons { get; private set; }

    /// <summary>Quand l'admin a décidé (relu, choisi ou rétabli après un refus) ; vide tant que personne n'a rien décidé.</summary>
    public DateTimeOffset? DecidedAt { get; private set; }

    public DateTimeOffset CreatedAt { get; private set; }

    public DateTimeOffset? RejectedAt { get; private set; }

    /// <summary>Dernière lecture par un mode (au plus une mise à jour par jour) : une ligne active que personne n'a lue depuis des mois est purgée.</summary>
    public DateTimeOffset LastReadAt { get; private set; }

    private static string Cut(string text) => text.Length > MaxTextLength ? text[..MaxTextLength] : text;
}
