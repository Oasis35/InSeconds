import { SoundService } from '../../core/sound/sound.service';
import { answerSound } from '../domain/answer-sound';
import { TrackRoundStore } from './track-round.store';

/** Ce que le serveur rend à une réponse : le morceau corrigé, ou une seconde tentative offerte (piège 51). */
export type RoundAnswerOutcome<A> =
  | { readonly kind: 'answered'; readonly answered: A }
  | { readonly kind: 'retry'; readonly artistFound: boolean; readonly titleFound: boolean };

/** Ce que la manche lit et écrit de l'état du mode pour prendre en compte une réponse. */
export interface RoundAnswerHost<A extends { readonly position: number }> {
  readonly round: InstanceType<typeof TrackRoundStore>;
  readonly sounds: SoundService;
  readonly results: () => readonly A[];
  readonly setResults: (results: readonly A[]) => void;
}

/**
 * Prend en compte la réponse du serveur, la même pour tous les modes. Une seconde tentative : rien n'est compté ni révélé, la manche rend la saisie
 * avec ce qui était juste (piège 51). Sinon le morceau corrigé entre dans les résultats (il remplace celui de la même position) puis la manche le révèle.
 */
export function applyAnswerOutcome<A extends { readonly position: number; readonly artistCorrect: boolean; readonly titleCorrect: boolean }>(
  host: RoundAnswerHost<A>,
  outcome: RoundAnswerOutcome<A>,
): void {
  if (outcome.kind === 'retry') {
    host.round.retryOffered({ artistFound: outcome.artistFound, titleFound: outcome.titleFound });
    host.sounds.play(answerSound(outcome.artistFound, outcome.titleFound));
    return;
  }
  const answered = outcome.answered;
  host.setResults([...host.results().filter(r => r.position !== answered.position), answered]);
  host.round.reveal();
  host.sounds.play(answerSound(answered.artistCorrect, answered.titleCorrect));
}
