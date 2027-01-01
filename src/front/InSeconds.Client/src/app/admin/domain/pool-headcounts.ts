import { PoolTrack, usageOf } from './pool-track';

/** Le mode dont le cooldown décide si un morceau est « tirable » : le Défi du jour. */
const COOLDOWN_MODE = 'daily';

const DAY_MS = 86_400_000;

/** Le jour qui suit `now` en UTC (le jour d'un défi est un jour UTC), `yyyy-MM-dd`. */
export function tomorrowOf(now: Date): string {
  return new Date(now.getTime() + DAY_MS).toISOString().slice(0, 10);
}

/** Un morceau que le tirage peut prendre : extrait disponible et morceau pas désactivé. */
function isPlayableTrack(track: Pick<PoolTrack, 'preview' | 'isDisabled'>): boolean {
  return !track.isDisabled && track.preview === 'available';
}

/**
 * Un morceau **tirable demain** : jouable (extrait disponible, pas désactivé) et sorti du cooldown du Défi du jour à la date de demain
 * (il n'a jamais été tiré, ou son déblocage `unlockDate` est au plus demain). C'est la règle de `GenerateDailyChallenge`, lue sur les
 * mêmes dates : un morceau tiré aujourd'hui n'en fait pas partie tant que le cooldown court.
 */
export function isDrawableTomorrow(track: PoolTrack, now: Date): boolean {
  if (!isPlayableTrack(track)) return false;
  const unlock = usageOf(track, COOLDOWN_MODE)?.unlockDate ?? null;
  return unlock === null || unlock <= tomorrowOf(now);
}

/**
 * Les effectifs du pool, avec les deux mots définis ici une fois pour toutes (l'écran en donne la définition en toutes lettres) :
 * **jouables** = extrait disponible et pas désactivé ; **tirables demain** = jouables hors cooldown du Défi du jour.
 */
export interface PoolHeadcounts {
  readonly total: number;
  readonly playable: number;
  readonly drawableTomorrow: number;
}

export function poolHeadcounts(tracks: readonly PoolTrack[], now: Date): PoolHeadcounts {
  return {
    total: tracks.length,
    playable: tracks.filter(isPlayableTrack).length,
    drawableTomorrow: tracks.filter(t => isDrawableTomorrow(t, now)).length,
  };
}
