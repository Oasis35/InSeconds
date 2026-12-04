/** La priorité qu'un import peut donner à un candidat : une indication de l'admin (A d'abord), jamais calculée. */
export type CandidatePriority = 'A' | 'B' | 'C';

export const CANDIDATE_PRIORITIES: readonly CandidatePriority[] = ['A', 'B', 'C'];

/** Où en est la lecture chez Deezer : pas encore lu, lu, ou inconnu de Deezer. */
export type CandidateStatus = 'pending' | 'ready' | 'not_found';

/** D'où vient un candidat : l'admin, la tâche de suggestion (Deezer) ou un contributeur. */
export type CandidateSource = 'manual' | 'suggestion' | 'contributor';

export const CANDIDATE_SOURCES: readonly CandidateSource[] = ['suggestion', 'contributor', 'manual'];

/** Un morceau du sas « À valider » : pas dans le pool, donc jamais tiré, tant que l'admin ne l'a pas ajouté. */
export interface Candidate {
  readonly id: number;
  readonly deezerTrackId: number;
  readonly priority: CandidatePriority | null;
  readonly source: CandidateSource;
  readonly status: CandidateStatus;
  readonly artist: string | null;
  readonly title: string | null;
  readonly releaseYear: number | null;
  readonly rank: number | null;
  /** L'état de l'extrait chez Deezer (`unknown` tant que le candidat n'est pas lu). */
  readonly preview: 'unknown' | 'available' | 'missing';
  /** Un morceau du pool a déjà cet identifiant Deezer. */
  readonly inCatalogue: boolean;
  readonly isDismissed: boolean;
  /** L'ajout au pool est demandé et pas encore fait. */
  readonly isAdding: boolean;
  /** Combien de comptes ont proposé ce morceau (0 : il ne vient pas d'une proposition). */
  readonly proposalCount: number;
  /** Le pseudo du premier compte qui l'a proposé ; `null` : aucun, ou compte effacé. */
  readonly proposedBy: string | null;
  /** Soumis au vote des contributeurs (il reste dans le sas : le vote n'est qu'un indice, le dernier clic est celui de l'admin). */
  readonly inVote: boolean;
  /** Les voix reçues (jamais le détail par pseudo : l'API n'en donne pas). */
  readonly votes: VoteTotals;
  /** Le total des voix atteint le minimum réglé : le résultat est assez solide pour être lu. */
  readonly voteResultReady: boolean;
}

/** Les voix d'un candidat au vote : oui, non, « ne connaît pas ». */
export interface VoteTotals {
  readonly yes: number;
  readonly no: number;
  readonly unknown: number;
}

export function voteTotal(votes: VoteTotals): number {
  return votes.yes + votes.no + votes.unknown;
}

/** Ce qu'on peut soumettre au vote : un candidat qu'on pourrait ajouter, pas déjà au vote ni écarté (la même règle que l'API). */
export function isVotable(candidate: Candidate): boolean {
  return isAddable(candidate) && !candidate.isDismissed && !candidate.inVote;
}

/** Ceux qui sont au vote en ce moment (écartés exclus : un écarté n'est plus au vote) : le chiffre de la pastille « Au vote ». */
export function voteCount(candidates: readonly Candidate[]): number {
  return candidates.filter(c => c.inVote && !c.isDismissed).length;
}

/** Ce qu'on peut cocher, ajouter ou écouter : lu, avec un extrait, pas déjà au pool, pas déjà en cours d'ajout. */
export function isAddable(candidate: Candidate): boolean {
  return candidate.status === 'ready' && candidate.preview === 'available' && !candidate.inCatalogue && !candidate.isAdding;
}

/** Ceux qui restent à traiter (ni écartés, ni ajoutés) : le chiffre de l'onglet et du segment « À valider ». */
export function todoCount(candidates: readonly Candidate[]): number {
  return candidates.filter(c => !c.isDismissed).length;
}

/** Le filtre de la liste : à traiter, au vote (une partie de « à traiter »), ou écartés. */
export type CandidateView = 'todo' | 'vote' | 'dismissed';

export type PriorityFilter = CandidatePriority | 'none' | null;

/** Le filtre d'origine : une origine, ou toutes (`null`). */
export type SourceFilter = CandidateSource | null;

/** Les candidats d'une vue (les ajoutés quittent le sas : la liste n'en a plus). */
export function candidatesOf(
  candidates: readonly Candidate[], view: CandidateView, priority: PriorityFilter, source: SourceFilter = null,
): Candidate[] {
  return candidates
    .filter(c => c.isDismissed === (view === 'dismissed'))
    .filter(c => view !== 'vote' || c.inVote)
    .filter(c => source === null || c.source === source)
    .filter(c => priority === null || (priority === 'none' ? c.priority === null : c.priority === priority));
}

/** A, B, C puis sans priorité, et dans chacune le plus connu (rang Deezer) d'abord ; les morceaux pas encore lus à la fin. */
export function sortCandidates(candidates: readonly Candidate[]): Candidate[] {
  const order = (c: Candidate) => (c.priority === null ? CANDIDATE_PRIORITIES.length : CANDIDATE_PRIORITIES.indexOf(c.priority));
  return [...candidates].sort((a, b) =>
    order(a) - order(b) || (b.rank ?? -1) - (a.rank ?? -1) || a.id - b.id);
}
