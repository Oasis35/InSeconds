using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Domain;

namespace InSeconds.Api.Modules.Playlists.Application;

/// <summary>
/// Les défis déjà tirés suivent la revue des remplacements. Catalogue ne connaît pas Playlists : quand l'admin refuse ou change un remplacement, rien ne part vers les défis ; c'est
/// Playlists qui se réaligne, **au moment où un joueur démarre le défi ou en lit les extraits** (avant tout appel à Deezer), sur ce que Catalogue dit aujourd'hui. **Seul un couple refusé fait bouger
/// un morceau** : un morceau posé en remplacement d'un original (<see cref="ChallengeTrack.SubstitutedFromTrackId"/>) dont le couple (original, morceau) est refusé reprend le remplaçant actif de cet
/// original (« Changer » refuse l'ancienne ligne et en pose une neuve), ou l'original lui-même s'il n'y en a aucun, ou si le nouveau remplaçant est déjà dans le défi : le titre redevient muet et le reste,
/// un original qui a une ligne n'est plus cherché (piège 61). Une ligne purgée (ni active ni refusée) ou une chaîne de remplacements ne change rien. Jamais pendant une partie en cours, ni sur un
/// morceau déjà répondu par quelqu'un (gardes dans l'UPDATE du magasin).
/// </summary>
public static class ChallengeRealignment
{
    /// <summary>Réaligne ce défi sur les décisions de l'admin ; rend vrai si un morceau a changé (le défi chargé est alors à jour). Sans morceau de remplacement : aucune requête.</summary>
    public static async Task<bool> RealignAsync(Challenge challenge, IChallengeStore challenges, ITrackSubstitutions substitutions, CancellationToken ct)
    {
        var substituted = challenge.Tracks.Where(t => t.SubstitutedFromTrackId is not null).Select(t => (Current: t.DeezerTrackId, Original: t.SubstitutedFromTrackId!.Value)).ToList();
        if (substituted.Count == 0)
            return false;

        var originals = substituted.Select(s => s.Original).Distinct().ToList();
        var rejected = await substitutions.PeekRejectedAsync(originals, ct);
        // Le cas courant (rien de refusé) ne coûte qu'une lecture.
        if (!substituted.Any(s => rejected.Any(r => r.OriginalDeezerTrackId == s.Original && r.ReplacementDeezerTrackId == s.Current)))
            return false;

        var active = await substitutions.PeekAsync(originals, ct);
        var moves = Plan(substituted, active, rejected, challenge.Tracks.Select(t => t.DeezerTrackId).ToHashSet());
        return moves.Count > 0 && (await challenges.RealignTracksAsync(challenge.Id, moves, ct)).Count > 0;
    }

    /// <summary>
    /// Ce qui change : pour chaque morceau dont le couple est refusé, le remplaçant actif de son original s'il y en a un de libre dans le défi, sinon l'original (artiste et titre gardés par Catalogue).
    /// Rien pour un morceau dont le couple n'est pas refusé.
    /// </summary>
    public static IReadOnlyList<TrackRealignment> Plan(
        IEnumerable<(long Current, long Original)> substituted, IReadOnlyDictionary<long, SubstitutionInfo> active, IReadOnlyList<RejectedSubstitution> rejected, IReadOnlySet<long> present)
    {
        var taken = new HashSet<long>(present);
        var moves = new List<TrackRealignment>();
        foreach (var (current, original) in substituted)
        {
            if (rejected.FirstOrDefault(r => r.OriginalDeezerTrackId == original && r.ReplacementDeezerTrackId == current) is not { } refused)
                continue;

            if (active.TryGetValue(original, out var info) && info.ReplacementDeezerTrackId != current && taken.Add(info.ReplacementDeezerTrackId))
                moves.Add(new TrackRealignment(original, current, info.ReplacementDeezerTrackId, info.ReplacementArtist, info.ReplacementTitle, info.Kind));
            else if (taken.Add(original))
                moves.Add(new TrackRealignment(original, current, original, refused.OriginalArtist, refused.OriginalTitle, null));
        }

        return moves;
    }
}
