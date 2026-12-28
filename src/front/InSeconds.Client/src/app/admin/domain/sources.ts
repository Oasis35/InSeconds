import { ContributionsSummary } from './contributions';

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

/** Un morceau du pool pour qui MusicBrainz n'a pas répondu. */
export interface UncheckedTrack {
  id: number;
  artist: string;
  title: string;
  /** Faux : le code qui sert à l'interroger n'est pas encore lu chez Deezer. */
  hasIsrc: boolean;
}

/** Où en est la vérification des années par MusicBrainz. */
export interface MusicBrainzStatus {
  /** La vérification du pool est ouverte. */
  enabled: boolean;
  poolTotal: number;
  poolChecked: number;
  candidatesTotal: number;
  candidatesChecked: number;
  /** La dernière réponse reçue pour un morceau du pool ; `null` : aucune. */
  lastCheckedAt: Date | null;
  /** Les morceaux du pool vérifiés ce jour-là. */
  lastCheckedCount: number;
  waiting: readonly UncheckedTrack[];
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
  musicBrainz: MusicBrainzStatus;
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

/** Une source demande un coup d'œil : une playlist suivie que la tâche n'a jamais lue (le point d'alerte du bouton « Sources »). */
export function sourcesNeedAttention(sources: Pick<Sources, 'playlists'>): boolean {
  return sources.playlists.some(p => p.lastReadAt === null);
}

/** Une tranche sous sa cible : de combien de points. */
export interface PoolShortfall {
  band: PoolBand;
  gap: number;
}

/** Les tranches qui manquent (écart d'au moins `SHORTFALL_MIN_POINTS`), la plus en retard d'abord ; vide : le pool est équilibré (ou vide). */
export function poolShortfalls(pool: PoolBalance): PoolShortfall[] {
  if (pool.total === 0) return [];
  return pool.bands
    .map(band => ({ band, gap: band.targetPercent - band.percent }))
    .filter(entry => entry.gap >= SHORTFALL_MIN_POINTS)
    .sort((a, b) => b.gap - a.gap);
}

/** Comment écrire une tranche en toutes lettres : « ≤ 2009 », « 2010-2014 » ou « 2023+ ». */
export function bandText(band: Pick<PoolBand, 'from' | 'to'>): string {
  switch (bandShape(band)) {
    case 'upTo':
      return `≤ ${band.to}`;
    case 'from':
      return `${band.from}+`;
    default:
      return `${band.from}-${band.to}`;
  }
}

/** Le dernier passage des suggestions Deezer, d'après les playlists : le jour le plus récent où l'une a été lue, et ce que les playlists lues ce jour-là ont déposé ; `null` : rien n'a jamais été lu. */
export function lastDeezerPass(playlists: readonly Pick<FollowedPlaylist, 'lastReadAt' | 'lastAdded'>[]): { date: Date; added: number } | null {
  const read = playlists.filter((p): p is { lastReadAt: Date; lastAdded: number | null } => p.lastReadAt !== null);
  if (read.length === 0) return null;
  const day = (d: Date): string => d.toISOString().slice(0, 10);
  const latest = read.reduce((max, p) => (p.lastReadAt > max ? p.lastReadAt : max), read[0].lastReadAt);
  const sameDay = read.filter(p => day(p.lastReadAt) === day(latest));
  return { date: latest, added: sameDay.reduce((sum, p) => sum + (p.lastAdded ?? 0), 0) };
}

/** Combien de sources alimentent le sas sur celles que l'écran montre : Deezer (interrupteur des suggestions), YouTube (clé présente et interrupteur ouvert) et, si sa lecture a réussi, les contributeurs. */
export function countActiveSources(sources: Pick<Sources, 'enabled' | 'youtube'>, contributions: Pick<ContributionsSummary, 'enabled'> | null): { active: number; total: number } {
  const states = [sources.enabled, sources.youtube.configured && sources.youtube.enabled];
  if (contributions) states.push(contributions.enabled);
  return { active: states.filter(Boolean).length, total: states.length };
}

/** Les playlists suivies que la tâche n'a jamais lues. */
export function neverReadCount(playlists: readonly Pick<FollowedPlaylist, 'lastReadAt'>[]): number {
  return playlists.filter(p => p.lastReadAt === null).length;
}
