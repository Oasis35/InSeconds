/**
 * Où en est la recherche des versions jouables des titres muets : en cours, finie, arrêtée (Deezer n'a pas répondu, ou la file n'avance plus), ou rien de connu
 * (l'état vit en mémoire côté serveur : un redémarrage l'oublie).
 */
export type AdminSearchState = 'running' | 'done' | 'unavailable' | 'stalled' | 'idle';

export interface AdminSilentSearch {
  /** Les muets qui ont une version jouable. */
  replaced: number;
  /** Les muets sans solution (cherchés sans succès, ou refusés). */
  withoutVersion: number;
  /** Les muets encore à chercher. */
  left: number;
  state: AdminSearchState;
  /** En cours : son début ; arrêtée : son arrêt ; finie : le dernier titre traité ; instant ISO, `null` si inconnu. */
  since: string | null;
}

const MINUTE_S = 60;
const HOUR_S = 3600;

/** « il y a 40 s », « il y a 4 min », « il y a 2 h » : depuis combien de temps une recherche tourne (jamais dans le futur, si l'horloge de l'appareil retarde). */
export function timeAgo(since: string, now: number, lang: string): string {
  const seconds = Math.max(0, Math.round((now - Date.parse(since)) / 1000));
  const format = new Intl.RelativeTimeFormat(lang === 'en' ? 'en-GB' : 'fr-FR', { style: 'short' });
  if (seconds < MINUTE_S) return format.format(-seconds, 'second');
  if (seconds < HOUR_S) return format.format(-Math.floor(seconds / MINUTE_S), 'minute');
  return format.format(-Math.floor(seconds / HOUR_S), 'hour');
}
