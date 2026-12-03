/** La réponse d'un contributeur à « Tu le reconnais ? » : les trois noms de l'API. */
export type VoteChoice = 'yes' | 'no' | 'unknown';

/** Un morceau soumis au vote, sans pochette (piège 47) ; `myChoice` est la voix de ce contributeur, `null` tant qu'il n'a pas voté. */
export interface VoteTrack {
  readonly candidateId: number;
  readonly artist: string;
  readonly title: string;
  readonly releaseYear: number | null;
  readonly myChoice: VoteChoice | null;
}

export function isVoteChoice(value: string | undefined): value is VoteChoice {
  return value === 'yes' || value === 'no' || value === 'unknown';
}

/** Les morceaux qui attendent encore une voix : c'est le nombre de la pastille. */
export function toVoteCount(tracks: readonly VoteTrack[]): number {
  return tracks.filter(track => track.myChoice === null).length;
}

/** « Artiste · 2003 », ou l'artiste seul quand l'année est inconnue. */
export function voteSubtitle(track: VoteTrack): string {
  return track.releaseYear === null ? track.artist : `${track.artist} · ${track.releaseYear}`;
}
