import { motionReduced } from './reduced-motion';

/** Les vibrations du jeu, en millisecondes (vibre, pause, vibre) : courtes, une par moment fort. */
const PATTERNS = {
  /** Tout trouvé, un jalon : deux petits coups. */
  success: [20, 40, 30],
  /** La moitié trouvée, un vote parti : un coup léger. */
  light: [20],
  /** Rien trouvé : un coup plus long. */
  miss: [60],
} as const;

/** Fait vibrer le téléphone une fois. Sans effet là où le navigateur ne sait pas le faire (iPhone, ordinateur) et en mouvement réduit. */
export function vibrate(kind: keyof typeof PATTERNS): void {
  if (motionReduced() || typeof navigator.vibrate !== 'function') return;
  navigator.vibrate([...PATTERNS[kind]]);
}
