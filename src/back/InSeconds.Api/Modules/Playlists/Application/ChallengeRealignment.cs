using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Domain;

namespace InSeconds.Api.Modules.Playlists.Application;

/// <summary>
/// Les défis déjà tirés suivent la revue des remplacements. Catalogue ne connaît pas Playlists : quand l'admin refuse ou change un remplacement, rien ne part vers les défis ; c'est
/// Playlists qui se réaligne, **au moment où un joueur démarre le défi ou en lit les extraits** (avant tout appel à Deezer), sur ce que Catalogue dit aujourd'hui. Un morceau posé en
/// remplacement d'un original (<see cref="ChallengeTrack.SubstitutedFromTrackId"/>) reprend le remplaçant actif de cet original s'il a changé, ou l'original lui-même si ce couple a été refusé
/// et qu'il n'en reste aucun d'actif (le titre redevient muet, il sera vu muet au jeu et cherché de nouveau). Jamais pendant une partie en cours (garde dans l'UPDATE du magasin) ; une
/// ligne purgée par la tâche de nuit (ni active ni refusée) ne change rien.
/// </summary>
public static class ChallengeRealignment
{
    /// <summary>Réaligne ce défi sur les décisions de l'admin ; rend vrai si un morceau a changé (le défi chargé est alors à jour). Sans morceau de remplacement : aucune requête.</summary>
    public static async Task<bool> RealignAsync(Challenge challenge, IChallengeStore challenges, ITrackSubstitutions substitutions, CancellationToken ct)
    {
        var substituted = challenge.Tracks.Where(t => t.SubstitutedFromTrackId is not null).ToList();
        if (substituted.Count == 0)
            return false;

        var originals = substituted.Select(t => t.SubstitutedFromTrackId!.Value).Distinct().ToList();
        var active = await substitutions.PeekAsync(originals, ct);
        var withoutActive = originals.Where(o => !active.ContainsKey(o)).ToList();
        var refused = withoutActive.Count == 0 ? [] : await substitutions.PeekRefusedAsync(withoutActive, ct);
        var moves = Plan(substituted, active, refused, challenge.Tracks.Select(t => t.DeezerTrackId).ToHashSet());
        return moves.Count > 0 && (await challenges.RealignTracksAsync(challenge.Id, moves, ct)).Count > 0;
    }

    /// <summary>Ce qui change : pour chaque morceau de remplacement, le remplaçant actif de son original s'il a changé, sinon l'original si son couple est refusé. Rien pour un morceau déjà aligné.</summary>
    public static IReadOnlyList<TrackRealignment> Plan(
        IEnumerable<ChallengeTrack> substituted, IReadOnlyDictionary<long, SubstitutionInfo> active, IReadOnlyList<RefusedSubstitution> refused, IReadOnlySet<long> present)
    {
        var moves = new List<TrackRealignment>();
        foreach (var track in substituted)
        {
            var original = track.SubstitutedFromTrackId!.Value;
            if (active.TryGetValue(original, out var info))
            {
                if (info.ReplacementDeezerTrackId != track.DeezerTrackId && !present.Contains(info.ReplacementDeezerTrackId))
                    moves.Add(new TrackRealignment(original, track.DeezerTrackId, info.ReplacementDeezerTrackId, info.ReplacementArtist, info.ReplacementTitle, info.Kind));
            }
            else if (refused.FirstOrDefault(r => r.OriginalDeezerTrackId == original && r.ReplacementDeezerTrackId == track.DeezerTrackId) is { } back && !present.Contains(original))
            {
                moves.Add(new TrackRealignment(original, track.DeezerTrackId, original, back.OriginalArtist, back.OriginalTitle, null));
            }
        }

        return moves;
    }
}
