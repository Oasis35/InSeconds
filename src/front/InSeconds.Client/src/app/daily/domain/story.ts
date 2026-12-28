import { DayStats, TrackStat } from './daily';

/** Ce qu'un morceau a donné : l'artiste et le titre, l'un des deux, ou rien. */
export type StoryResult = 'both' | 'one' | 'none';

/** Un morceau tel qu'une image le montre : ni artiste, ni titre, ni pochette, ni identifiant (piège 31 : elle est vue par qui n'a pas joué). */
export interface StoryTrack {
  readonly result: StoryResult;
  readonly listenedSeconds: number;
  readonly releaseYear: number | null;
}

export interface StoryBar {
  /** La part de la tranche la plus haute, de 0 à 1 : jamais un nombre de joueurs. */
  readonly height: number;
  readonly own: boolean;
}

/** Ce que les trois images à partager en story disent d'une partie terminée. */
export interface StoryData {
  /** Jour de jeu UTC (`aaaa-mm-jj`). */
  readonly gameDay: string;
  readonly score: number;
  readonly tracks: readonly StoryTrack[];
  /** Les morceaux dont l'artiste ou le titre est trouvé. */
  readonly recognised: number;
  readonly listenedSeconds: number;
  /** `null` : trop peu de joueurs (le serveur ne le donne pas) ou personne derrière soi. */
  readonly betterThanPercent: number | null;
  /** La répartition des scores du jour ; vide quand il n'y a pas de pourcentage à montrer. */
  readonly bars: readonly StoryBar[];
}

function result(track: TrackStat): StoryResult {
  if (track.artistCorrect && track.titleCorrect) return 'both';
  return track.artistCorrect || track.titleCorrect ? 'one' : 'none';
}

/** `null` tant que la partie du jour n'est pas terminée. */
export function storyData(stats: DayStats, gameDay: string): StoryData | null {
  const score = stats.yourScore;
  if (score === null || stats.tracks.length === 0) return null;
  const tracks = stats.tracks.map(t => ({ result: result(t), listenedSeconds: t.listenedSeconds ?? 0, releaseYear: t.releaseYear }));
  const percent = stats.betterThanPercent !== null && stats.betterThanPercent > 0 ? stats.betterThanPercent : null;
  const highest = Math.max(0, ...stats.scoreDistribution.map(b => b.count));
  return {
    gameDay,
    score,
    tracks,
    recognised: tracks.filter(t => t.result !== 'none').length,
    // Les paliers vont au dixième : sans arrondi, leur somme traînerait des décimales.
    listenedSeconds: Math.round(tracks.reduce((sum, t) => sum + t.listenedSeconds, 0) * 10) / 10,
    betterThanPercent: percent,
    bars: percent === null || highest === 0
      ? []
      : stats.scoreDistribution.map(b => ({ height: b.count / highest, own: score >= b.minScore && score <= b.maxScore })),
  };
}
