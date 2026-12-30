/** Ce dont le calcul des points a besoin des réglages d'un mode : le barème des paliers et le pourcentage de la seconde tentative. */
export interface RoundScoring {
  /** Ce que rapporte chaque palier, artiste et titre trouvés. */
  readonly durationScores: readonly { readonly seconds: number; readonly score: number }[];
  /** Le pourcentage du score à la seconde tentative (0 : pas de seconde tentative). */
  readonly retryScorePercent: number;
}

/**
 * Les points en jeu d'une manche : ce que rapporterait le morceau trouvé en entier au palier `seconds` (barème des paliers de `RoundScoring`, réglages `Daily:*` partagés par les modes),
 * à la seconde tentative multiplié par `Daily:RetryScorePercent`, arrondi comme le serveur
 * (`DurationScoringPolicy` : au pair le plus proche). Un palier sans barème vaut 0.
 */
export function stakeAt(settings: RoundScoring, seconds: number, isRetry = false): number {
  // Le dernier barème du palier s'il est en double, comme le serveur.
  const found = settings.durationScores.reduce((score, d) => (d.seconds === seconds ? d.score : score), 0);
  return isRetry ? roundHalfEvenRatio(found, settings.retryScorePercent) : found;
}

/** Ce que rapporte un seul des deux (artiste, titre) sur un palier qui vaut `base` : la moitié, arrondie comme le serveur. */
export function halfStake(base: number): number {
  return roundHalfEvenRatio(base, 50);
}

/** `score × percent ÷ 100` arrondi comme le serveur, sans flottant : une moitié exacte (reste de 50) va au pair le plus proche. */
function roundHalfEvenRatio(score: number, percent: number): number {
  const whole = Math.floor((score * percent) / 100);
  const remainder = (score * percent) % 100;
  if (remainder === 50) return whole % 2 === 0 ? whole : whole + 1;
  return remainder > 50 ? whole + 1 : whole;
}
