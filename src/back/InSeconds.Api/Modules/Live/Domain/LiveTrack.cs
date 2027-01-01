using InSeconds.Api.Modules.Gameplay.Contracts;

namespace InSeconds.Api.Modules.Live.Domain;

/// <summary>Le morceau d'un arrêt, prêt à jouer : ses noms de référence, ce qu'il révèle une fois répondu, et l'adresse signée de son extrait (jamais dans un journal, piège 14).</summary>
/// <param name="Waveform">La forme de l'extrait, si elle est calculée.</param>
/// <param name="FoundRate">La part des joueurs qui l'ont trouvé, pour les faux adversaires ; vide : trop peu l'ont entendu.</param>
/// <param name="ReleaseYear">Pour l'indice « décennie » ; vide si inconnue.</param>
/// <param name="ArtistCountry">Pour l'indice « pays » ; vide s'il n'est pas connu.</param>
public sealed record LiveTrack(
    int TrackId, long DeezerTrackId, TrackNames Names, string DisplayTitle, string? CoverUrl, string PreviewUrl, byte[]? Waveform, double? FoundRate = null,
    int? ReleaseYear = null, string? ArtistCountry = null);

/// <summary>Les durées du live, relues à chaque appel (réglages à chaud).</summary>
/// <param name="Track">Le temps laissé pour répondre à un morceau.</param>
/// <param name="Pause">Le compte à rebours entre la dernière réponse et le morceau suivant.</param>
/// <param name="Absence">Sans signe de vie depuis ce délai, un joueur n'est plus attendu.</param>
public sealed record LiveTimings(TimeSpan Track, TimeSpan Pause, TimeSpan Absence);
