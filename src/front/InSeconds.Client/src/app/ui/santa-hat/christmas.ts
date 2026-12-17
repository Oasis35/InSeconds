/**
 * Le décor de Noël (bonnet, neige) : du 1er au 25 décembre inclus, d'après la date du téléphone du joueur, chaque année.
 * Passé le 25, tout disparaît seul, sans déploiement. Pour le retirer pour de bon : supprimer `ui/santa-hat` et `ui/snowfall`, puis leurs usages
 * (`BrandComponent`, `ShareButtonComponent` / `HomeDoneCardComponent` pour le bonnet, `DecorBackgroundComponent` / `HomePage` pour la neige).
 */
export function isChristmasSeason(now: Date): boolean {
  return now.getMonth() === 11 && now.getDate() <= 25;
}
