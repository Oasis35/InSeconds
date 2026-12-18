/**
 * Le décor du Nouvel An : la veille (31 décembre) puis du 1er au 5 janvier inclus, d'après la date du téléphone du joueur, chaque année.
 * Passé le 5, tout disparaît seul, sans déploiement. Pour le retirer pour de bon : supprimer `ui/new-year`, puis ses usages
 * (`BrandComponent`, `HomePage` et `home/data-access/new-year-burst.ts`).
 */
export type NewYearPhase = 'eve' | 'year';

export interface NewYearSeason {
  readonly phase: NewYearPhase;
  /** L'année affichée dans la pastille : celle qui finit la veille, celle qui commence ensuite. */
  readonly year: number;
}

export function newYearSeason(now: Date): NewYearSeason | null {
  const day = now.getDate();
  if (now.getMonth() === 11 && day === 31) return { phase: 'eve', year: now.getFullYear() };
  if (now.getMonth() === 0 && day <= 5) return { phase: 'year', year: now.getFullYear() };
  return null;
}

/** Les gerbes ne partent que les 1er et 2 janvier ; du 3 au 5, la pastille qui alterne reste seule. */
export function burstsAllowed(now: Date): boolean {
  return now.getMonth() === 0 && now.getDate() <= 2;
}

/**
 * La saison est-elle ouverte maintenant ? Jamais au prérendu (pas de `window` : le HTML statique ne porte pas la date du build) :
 * les composants l'évaluent une fois dans le navigateur, à l'ouverture de la page.
 */
export function newYearNow(): NewYearSeason | null {
  return typeof window === 'undefined' ? null : newYearSeason(new Date());
}
