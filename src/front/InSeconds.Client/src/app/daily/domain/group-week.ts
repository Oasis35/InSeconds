/** Le résultat d'un groupe la semaine passée : son rang, et qui d'autre a fini premier. */
export interface GroupWeekLine {
  readonly group: string;
  readonly winners: readonly string[];
  readonly tied: boolean;
  readonly rank: number;
}

export interface GroupWeek {
  /** Le lundi de la semaine, `aaaa-mm-jj`. */
  readonly weekStart: string;
  readonly groups: readonly GroupWeekLine[];
}

/** Le résultat ne fait signe (cloche agitée, nombre violet) que du lundi au mercredi inclus, en jours UTC ; ensuite il se lit sans appeler. */
export function groupWeekSignals(weekStart: string, now: Date): boolean {
  // `weekStart` est le lundi de la semaine passée : dix jours plus tard, c'est le jeudi de la semaine en cours.
  return now.getTime() < Date.parse(weekStart) + 10 * 86_400_000;
}

/** La clé de la ligne d'un groupe dans la cloche. */
export function groupWeekKey(line: GroupWeekLine): 'won' | 'tied' | 'lostOne' | 'lostMany' {
  if (line.rank === 1) return line.tied ? 'tied' : 'won';
  return line.winners.length > 1 ? 'lostMany' : 'lostOne';
}
