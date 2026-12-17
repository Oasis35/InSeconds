/**
 * Le décor de Noël (bonnet, neige) : du 1er au 25 décembre inclus, d'après la date du téléphone du joueur, chaque année.
 * Passé le 25, tout disparaît seul, sans déploiement. Pour le retirer pour de bon : supprimer `ui/santa-hat` et `ui/snowfall`, puis leurs usages
 * (`BrandComponent`, `ShareButtonComponent` / `HomeDoneCardComponent` pour le bonnet, `DecorBackgroundComponent` / `HomePage` pour la neige).
 */
export function isChristmasSeason(now: Date): boolean {
  return now.getMonth() === 11 && now.getDate() <= 25;
}

/**
 * Le décor est-il de saison maintenant ? Jamais au prérendu (pas de `window` : le HTML statique ne porte pas la date du build) :
 * les composants l'évaluent une fois dans le navigateur, à l'ouverture de la page.
 */
export function christmasNow(): boolean {
  return typeof window !== 'undefined' && isChristmasSeason(new Date());
}
