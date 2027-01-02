import { flyInto, slideIn } from '../../../ui/motion/motion';

/**
 * L'enchaînement entre deux morceaux, sur la page du mode : la réponse file vers son trait de progression pendant que le morceau suivant glisse
 * depuis la droite. À appeler **après** avoir lancé le morceau suivant (le son part d'abord), dans le même clic : la carte de la réponse est
 * encore à l'écran, et c'est une copie qui s'envole.
 */
export function animateTrackChange(page: HTMLElement): void {
  const find = (name: string) => page.querySelector<HTMLElement>(`[data-motion="${name}"]`);
  const card = find('reveal'), segment = find('progress-current'), round = find('round');
  if (card && segment) flyInto(card, segment);
  if (round) slideIn(round);
}
