/** Une playlist Deezer suivie par les suggestions du sas. */
export interface FollowedPlaylist {
  playlistId: number;
  title: string;
  trackCount: number;
  /** Le dernier passage qui l'a lue ; `null` : jamais lue. */
  lastReadAt: Date | null;
  /** Morceaux que ce passage en a déposés dans le sas. */
  lastAdded: number | null;
}

/** Une tranche d'années du pool : sa part réelle et sa part visée. `from` ou `to` vide : tranche ouverte de ce côté. */
export interface PoolBand {
  from: number | null;
  to: number | null;
  count: number;
  percent: number;
  targetPercent: number;
}

export interface PoolBalance {
  total: number;
  bands: readonly PoolBand[];
}

/** Les clips YouTube : la présence de la clé (jamais dite à l'écran), les deux interrupteurs (basculables à l'écran), les recherches du jour et ce qui attend. */
export interface YoutubeStatus {
  readonly configured: boolean;
  readonly enabled: boolean;
  /** L'interrupteur de la recherche automatique des clips. */
  readonly findClipsEnabled: boolean;
  readonly searchesToday: number;
  /** Les candidats en attente de leur clip. */
  readonly pendingCount: number;
}

export interface Sources {
  /** L'interrupteur des suggestions. */
  enabled: boolean;
  /** Candidats déposés au plus à chaque passage. */
  perRun: number;
  maxPlaylists: number;
  /** Les candidats du sas dont les fans de l'artiste ne sont pas connus : ce que « Relire les fans » remet à la lecture. */
  candidatesWithoutFans: number;
  playlists: readonly FollowedPlaylist[];
  pool: PoolBalance;
  youtube: YoutubeStatus;
}

/** Ce que Deezer dit d'une playlist collée, avant de la suivre. */
export interface CheckedPlaylist {
  playlistId: number;
  title: string;
  trackCount: number;
  alreadyFollowed: boolean;
}

/** Un écart d'au moins ce nombre de points sous la cible compte comme « il manque » (en dessous, le pool est jugé équilibré). */
export const SHORTFALL_MIN_POINTS = 5;

/** Les bornes permises du nombre de candidats par passage (celles de l'API). */
export const PER_RUN_MIN = 1;
export const PER_RUN_MAX = 100;

export type BandShape = 'upTo' | 'range' | 'from';

/** Comment dire la tranche : « ≤ 2009 », « 2010-2014 » ou « 2023 et + ». */
export function bandShape(band: Pick<PoolBand, 'from' | 'to'>): BandShape {
  if (band.from === null) return 'upTo';
  return band.to === null ? 'from' : 'range';
}

/** La tranche la plus sous sa cible, si l'écart atteint `SHORTFALL_MIN_POINTS` ; `null` : le pool est équilibré (ou vide). */
export function biggestShortfall(pool: PoolBalance): PoolBand | null {
  if (pool.total === 0) return null;
  let worst: PoolBand | null = null;
  let worstGap = SHORTFALL_MIN_POINTS - 1;
  for (const band of pool.bands) {
    const gap = band.targetPercent - band.percent;
    if (gap > worstGap) {
      worst = band;
      worstGap = gap;
    }
  }
  return worst;
}

/** Une valeur de « candidats par passage » entière dans les bornes. */
export function isValidPerRun(value: number): boolean {
  return Number.isInteger(value) && value >= PER_RUN_MIN && value <= PER_RUN_MAX;
}

/** Une source demande un coup d'œil : une playlist suivie que la tâche n'a jamais lue (le point d'alerte du bouton « Sources »). */
export function sourcesNeedAttention(sources: Pick<Sources, 'playlists'>): boolean {
  return sources.playlists.some(p => p.lastReadAt === null);
}
