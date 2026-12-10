/** Le son d'une réponse corrigée : tout juste, à moitié juste (artiste ou titre), ou raté (le nom du son, que `SoundService` joue). */
export type AnswerSound = 'correct' | 'partial' | 'wrong';

export function answerSound(artistCorrect: boolean, titleCorrect: boolean): AnswerSound {
  if (artistCorrect && titleCorrect) return 'correct';
  return artistCorrect || titleCorrect ? 'partial' : 'wrong';
}
