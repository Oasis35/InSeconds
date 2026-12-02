import { SearchPick } from '../../ui/search/search-results/search-results.component';

/** La page et la feuille de détail que s'ouvre un résultat : `?joueur=`, `?groupe=` ou `?morceau=` (la feuille routée des pages Joueurs, Groupes, Morceaux). */
export function searchTarget(pick: SearchPick): { readonly commands: readonly string[]; readonly queryParams: Record<string, string> } {
  switch (pick.kind) {
    case 'player': return { commands: ['/admin', 'joueurs'], queryParams: { joueur: pick.hit.id } };
    case 'group': return { commands: ['/admin', 'groupes'], queryParams: { groupe: String(pick.hit.id) } };
    case 'track': return { commands: ['/admin', 'catalogue'], queryParams: { morceau: String(pick.hit.id) } };
  }
}
