/**
 * Un défi de groupe du joueur : à jouer ou joué (ligne du bloc « Défi de groupe » de la tuile des playlists), ou à suivre (l'onglet « Défis de groupe » de « Tes playlists » :
 * ceux qu'il a envoyés, et ceux terminés ou clos depuis moins de 7 jours).
 */
export interface GroupAlert {
  readonly code: string;
  readonly title: string;
  /** Qui défie : le pseudo du créateur ; `null` si son compte n'existe plus. */
  readonly creatorPseudo: string | null;
  readonly groupName: string;
  readonly memberCount: number;
  readonly playedCount: number;
  /** Le score du joueur et sa place parmi le groupe, une fois sa partie terminée ; `null` avant. */
  readonly myScore: number | null;
  readonly myRank: number | null;
  readonly groupId: number;
  /** C'est le défi que le joueur a envoyé à ce groupe. */
  readonly isMine: boolean;
  /** Ni clos, ni arrivé à sa date de fin. */
  readonly isActive: boolean;
  readonly expiresAt: Date;
  /** Quand il s'est terminé (clos ou date de fin) ; `null` tant qu'il est actif. */
  readonly endedAt: Date | null;
}

/** Ce que le bloc de la tuile montre : les défis reçus encore ouverts, joués ou non (les défis envoyés et les terminés sont dans l'onglet « Défis de groupe »). */
export function blockAlerts(alerts: readonly GroupAlert[]): readonly GroupAlert[] {
  return alerts.filter(alert => !alert.isMine && alert.isActive);
}

/** Un défi reçu, encore ouvert, que le joueur n'a pas joué : ce que le bloc de la tuile lui propose (▶). */
export function isToPlay(alert: GroupAlert): boolean {
  return !alert.isMine && alert.isActive && alert.myScore === null;
}

/** Ce que l'icône de suivi couvre : tout sauf ce qui attend d'être joué (le bloc s'en charge). */
export function followedAlerts(alerts: readonly GroupAlert[]): readonly GroupAlert[] {
  return alerts.filter(alert => !isToPlay(alert));
}

/** Ce que le joueur a vu de chaque défi suivi, par `code:groupe` : combien avaient joué, et si le défi était déjà fini. Gardé dans le navigateur, jamais envoyé. */
export type GroupSeen = Readonly<Record<string, { readonly played: number; readonly ended: boolean }>>;

export function alertKey(alert: GroupAlert): string {
  return `${alert.code}:${alert.groupId}`;
}

/** Du neuf sur ce défi depuis la dernière visite : quelqu'un de plus a joué, ou il vient de se terminer. Un défi jamais vu n'est pas du neuf (voir `withBaseline`). */
export function hasNews(alert: GroupAlert, seen: GroupSeen): boolean {
  const entry = seen[alertKey(alert)];
  return entry !== undefined && (alert.playedCount > entry.played || (!alert.isActive && !entry.ended));
}

/** Du neuf sur au moins un des défis suivis (l'icône de la tuile, la puce « Défis de groupe »). */
export function hasAnyNews(alerts: readonly GroupAlert[], seen: GroupSeen): boolean {
  return followedAlerts(alerts).some(alert => hasNews(alert, seen));
}

/** Le suivi garde seulement les défis encore listés, et note l'état d'un défi vu pour la première fois : ce qu'on découvre en arrivant n'est pas du neuf. */
export function withBaseline(seen: GroupSeen, alerts: readonly GroupAlert[]): GroupSeen {
  return Object.fromEntries(followedAlerts(alerts).map(alert => [alertKey(alert), seen[alertKey(alert)] ?? { played: alert.playedCount, ended: !alert.isActive }]));
}

/** Le joueur a ouvert l'onglet : tout ce qui est listé est vu. */
export function withSeen(alerts: readonly GroupAlert[]): GroupSeen {
  return Object.fromEntries(followedAlerts(alerts).map(alert => [alertKey(alert), { played: alert.playedCount, ended: !alert.isActive }]));
}

/** Lit ce que le navigateur a retenu ; tout ce qui est illisible donne un suivi vide. */
export function parseSeen(raw: string | null): GroupSeen {
  if (raw === null) return {};
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return {};
    return Object.fromEntries(
      Object.entries(value).filter(([, entry]) => typeof entry === 'object' && entry !== null && Number.isFinite((entry as { played?: unknown }).played) && typeof (entry as { ended?: unknown }).ended === 'boolean'),
    ) as GroupSeen;
  } catch {
    return {};
  }
}

/** Les défis que le joueur n'a pas encore terminés : ce qui allume le point de l'onglet Groupes. */
export function pendingAlerts(alerts: readonly GroupAlert[]): readonly GroupAlert[] {
  return alerts.filter(alert => alert.myScore === null);
}

/** Le bloc est réduit : tous les défis affichés ont été réduits par le joueur (un défi neuf rouvre le bloc). */
export function isCollapsed(alerts: readonly GroupAlert[], collapsedCodes: readonly string[]): boolean {
  return alerts.length > 0 && alerts.every(alert => collapsedCodes.includes(alert.code));
}

/** Ce que le navigateur retient de la réduction : les derniers codes réduits, sans doublon, au plus 10. */
export function withCollapsed(collapsedCodes: readonly string[], alerts: readonly GroupAlert[]): string[] {
  return [...new Set([...collapsedCodes, ...alerts.map(alert => alert.code)])].slice(-10);
}

/** Un membre dans le suivi d'un défi envoyé : « a joué » (avec son score) ou « pas encore » ; jamais « en cours ». */
export interface GroupMemberProgress {
  readonly pseudo: string;
  readonly played: boolean;
  readonly score: number | null;
  readonly isMe: boolean;
}

/** Le suivi d'un défi envoyé : `members` est `null` tant que le créateur n'a pas fini sa propre partie (seul le nombre de joueurs se lit). */
export interface GroupChallengeDetail {
  readonly groupName: string;
  readonly expiresAt: Date;
  readonly endedAt: Date | null;
  readonly isActive: boolean;
  readonly memberCount: number;
  readonly playedCount: number;
  readonly members: readonly GroupMemberProgress[] | null;
}
