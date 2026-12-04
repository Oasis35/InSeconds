/** Où en est une proposition : pas encore décidée, ajoutée au pool, ou écartée. */
export type ProposalOutcome = 'pending' | 'added' | 'dismissed';

/** Une proposition d'un contributeur, telle que l'admin la voit : le morceau (artiste, titre), la date et la décision. */
export interface Proposal {
  readonly deezerTrackId: number;
  readonly artist: string;
  readonly title: string;
  /** L'instant de la proposition (texte ISO). */
  readonly proposedAt: string;
  readonly outcome: ProposalOutcome;
  /** L'instant de la décision (texte ISO) ; `null` tant qu'elle n'est pas prise. */
  readonly decidedAt: string | null;
}

/** Ce qu'un contributeur a dit d'un morceau soumis au vote. */
export type VoteChoice = 'yes' | 'no' | 'unknown';

/** Un vote donné par un contributeur : le morceau, son dernier avis, la date du premier vote et ce que l'admin a décidé. */
export interface GivenVote {
  readonly deezerTrackId: number;
  readonly artist: string;
  readonly title: string;
  readonly choice: VoteChoice;
  /** L'instant du premier vote (texte ISO). */
  readonly votedAt: string;
  readonly outcome: ProposalOutcome;
  readonly decidedAt: string | null;
}

/** La fiche d'un contributeur : ses propositions comptées par décision, les plus récentes d'abord, puis ses votes. */
export interface Contributor {
  readonly playerId: string;
  readonly proposed: number;
  readonly pending: number;
  readonly added: number;
  readonly dismissed: number;
  readonly recent: readonly Proposal[];
  /** Le nombre de morceaux sur lesquels il a voté. */
  readonly voted: number;
  /** Ses votes les plus récents d'abord. */
  readonly votes: readonly GivenVote[];
}

/** Combien de propositions la fiche montre d'abord ; « Tout l'historique » montre le reste de ce que l'API rend. */
export const RECENT_PROPOSALS_SHOWN = 3;

/** Les réglages des propositions (l'interrupteur, le plafond du sas) et ce qui se passe cette semaine. */
export interface ContributionsSettings {
  readonly enabled: boolean;
  /** Au-delà de ce nombre de morceaux à traiter dans le sas, les propositions ne s'y ajoutent plus. */
  readonly maxSasToTreat: number;
  /** Les comptes qui ont le droit de proposer. */
  readonly contributors: number;
  readonly proposalsThisWeek: number;
}

/** Les bornes permises du plafond du sas (celles de l'API). */
export const MAX_SAS_MIN = 1;
export const MAX_SAS_MAX = 500;

/** Un plafond entier dans les bornes. */
export function isValidMaxSas(value: number): boolean {
  return Number.isInteger(value) && value >= MAX_SAS_MIN && value <= MAX_SAS_MAX;
}

/** Les réglages du vote : l'interrupteur, le plafond de morceaux ouverts en même temps, le minimum de voix pour lire un résultat. */
export interface VotesSettings {
  readonly enabled: boolean;
  readonly maxOpen: number;
  readonly minVotes: number;
  /** Les morceaux soumis au vote en ce moment. */
  readonly open: number;
}

/** Les bornes permises (celles de l'API). */
export const MAX_OPEN_MIN = 1;
export const MAX_OPEN_MAX = 200;
export const MIN_VOTES_MIN = 1;
export const MIN_VOTES_MAX = 50;

export function isValidMaxOpen(value: number): boolean {
  return Number.isInteger(value) && value >= MAX_OPEN_MIN && value <= MAX_OPEN_MAX;
}

export function isValidMinVotes(value: number): boolean {
  return Number.isInteger(value) && value >= MIN_VOTES_MIN && value <= MIN_VOTES_MAX;
}
