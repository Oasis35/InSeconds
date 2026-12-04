/** Un envoi du contributeur (« Tes envois ») : le morceau et la date, jamais la décision de l'admin (piège 54). */
export interface Proposal {
  readonly deezerTrackId: number;
  readonly artist: string;
  readonly title: string;
  readonly proposedAt: Date;
}

/** La période du filtre : les 7 ou 30 derniers jours, ou tout. */
export type ProposalPeriod = 'all' | '7d' | '30d';

export const PROPOSAL_PERIODS: readonly ProposalPeriod[] = ['7d', '30d', 'all'];

const DAY_MS = 24 * 60 * 60 * 1000;
const PERIOD_DAYS: Record<ProposalPeriod, number | null> = { all: null, '7d': 7, '30d': 30 };

/** Minuscules sans accents, pour qu'« alizee » trouve « Alizée ». */
function normalize(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

/** Garde les envois dont l'artiste ou le titre contient le texte, et qui datent de la période. Filtre côté navigateur, sur la liste complète. */
export function filterProposals(list: readonly Proposal[], text: string, period: ProposalPeriod, now: Date): Proposal[] {
  const needle = normalize(text);
  const days = PERIOD_DAYS[period];
  const since = days === null ? null : now.getTime() - days * DAY_MS;
  return list.filter(item =>
    (since === null || item.proposedAt.getTime() >= since) &&
    (needle === '' || normalize(item.artist).includes(needle) || normalize(item.title).includes(needle)));
}
