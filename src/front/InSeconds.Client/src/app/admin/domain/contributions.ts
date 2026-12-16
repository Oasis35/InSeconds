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

/** Ce que l'écran Sources montre des propositions : l'état de l'interrupteur (il se règle dans la page Réglages), les comptes et la semaine. */
export interface ContributionsSummary {
  readonly enabled: boolean;
  /** Les comptes qui ont le droit de proposer. */
  readonly contributors: number;
  readonly proposalsThisWeek: number;
}

/** Ce que l'écran Sources montre du vote : les morceaux soumis au vote en ce moment. */
export interface VotesSummary {
  readonly open: number;
}
