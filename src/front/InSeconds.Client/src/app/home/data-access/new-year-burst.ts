import { StoragePort } from '../../core/storage/storage.port';

/** Clé du stockage local : le jour (date locale) de la dernière gerbe du Nouvel An déjà tirée sur ce téléphone. */
export const NEW_YEAR_BURST_KEY = 'inseconds.newYearBurstDay';

/** Le jour local d'une date, tel qu'il est noté dans le stockage. */
export function burstDay(now: Date): string {
  return `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
}

/**
 * Les gerbes du Nouvel An partent **une fois par jour** (les 1er et 2 janvier, `burstsAllowed`), à la première ouverture de l'accueil ce jour-là : le jour est noté
 * dans le stockage local dès qu'elles sont tirées. À la page de n'appeler cette fonction que les jours de gerbes (pas la veille, pas hors saison).
 */
export function takeNewYearBurst(storage: StoragePort, day: string): boolean {
  if (storage.get(NEW_YEAR_BURST_KEY) === day) return false;
  storage.set(NEW_YEAR_BURST_KEY, day);
  return true;
}
