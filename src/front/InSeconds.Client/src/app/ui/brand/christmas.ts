/**
 * Le bonnet de Noël du logo : du 1er au 25 décembre inclus, d'après la date du téléphone du joueur, chaque année.
 * Passé le 25 il disparaît seul, sans déploiement ; pour le retirer pour de bon, supprimer ce fichier et le bonnet de `BrandComponent`.
 */
export function isChristmasSeason(now: Date): boolean {
  return now.getMonth() === 11 && now.getDate() <= 25;
}
