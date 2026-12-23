/**
 * Un défi de groupe du joueur : à jouer (« Tes défis » sur l'accueil), à lire dans la cloche, ou à suivre (l'onglet « Défis de groupe » de « Tes playlists » :
 * ceux qu'il a envoyés, et ceux terminés ; l'historique va jusqu'à la purge des défis, 90 jours après leur dernière partie).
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
  /** Ouvert : ni clos, ni arrivé à sa date de fin, et quelqu'un du groupe n'a pas encore joué (dès que tout le groupe a joué, le défi est terminé). */
  readonly isActive: boolean;
  readonly expiresAt: Date;
  /** Quand il s'est terminé (clos ou date de fin) ; `null` tant qu'il est ouvert, et quand il est terminé parce que tout le groupe a joué. */
  readonly endedAt: Date | null;
  /** Sur un défi envoyé par le joueur, une fois sa propre partie terminée : les pseudos des autres membres qui l'ont terminé ; vide sinon. */
  readonly playedBy: readonly string[];
}

/** Un défi reçu, encore ouvert, que le joueur n'a pas joué : ce que « Tes défis » lui propose sur l'accueil (▶). */
export function isToPlay(alert: GroupAlert): boolean {
  return !alert.isMine && alert.isActive && alert.myScore === null;
}

/** Ce que le suivi « du neuf » de l'onglet couvre : tout sauf ce qui attend d'être joué. */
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

/** Du neuf sur au moins un des défis suivis (la puce « Défis de groupe »). */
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

/** Les défis qui attendent le joueur (reçus, ouverts, pas joués) : ce qui allume le point de l'onglet Groupes et la pastille de la puce « Défis de groupe ». Jamais un défi terminé ni un défi envoyé. */
export function pendingAlerts(alerts: readonly GroupAlert[]): readonly GroupAlert[] {
  return alerts.filter(isToPlay);
}

/** Combien de temps un défi envoyé et terminé reste dans la cloche. */
export const BELL_ENDED_DAYS = 7;

/**
 * Ce que la cloche de l'accueil liste : d'abord les défis reçus à jouer, puis les défis envoyés qu'au moins un autre membre a terminés (encore ouverts, ou terminés depuis moins de
 * `BELL_ENDED_DAYS` jours), puis les défis reçus déjà joués et encore ouverts (leur détail se rouvre d'ici).
 */
export function bellAlerts(alerts: readonly GroupAlert[], now: Date = new Date()): readonly GroupAlert[] {
  const recent = (alert: GroupAlert) => alert.isActive || now.getTime() - endOf(alert, now).getTime() < BELL_ENDED_DAYS * 86_400_000;
  return [
    ...alerts.filter(isToPlay),
    ...alerts.filter(alert => alert.isMine && alert.playedBy.length > 0 && recent(alert)),
    ...playedReceived(alerts),
  ];
}

/** Les défis reçus, joués et encore ouverts. */
function playedReceived(alerts: readonly GroupAlert[]): readonly GroupAlert[] {
  return alerts.filter(alert => !alert.isMine && alert.isActive && alert.myScore !== null);
}

/** La date de fin d'un défi terminé ; terminé d'office (tout le groupe a joué avant l'échéance), il n'en a pas : `now`. */
function endOf(alert: GroupAlert, now: Date): Date {
  return alert.endedAt ?? (alert.expiresAt < now ? alert.expiresAt : now);
}

/** Les défis que la cloche a déjà montrés, par `code:groupe` : combien d'autres les avaient joués à sa dernière ouverture (0 pour un défi reçu). Gardé dans le navigateur, jamais envoyé. */
export type BellSeen = Readonly<Record<string, number>>;

/** Du neuf dans la cloche : un défi reçu à jouer jamais montré, ou un défi envoyé que quelqu'un de plus a joué depuis sa dernière ouverture. Un défi reçu déjà joué n'est jamais du neuf. */
export function isUnread(alert: GroupAlert, seen: BellSeen): boolean {
  const count = seen[alertKey(alert)];
  if (!alert.isMine) return alert.myScore === null && count === undefined;
  return count === undefined || alert.playedBy.length > count;
}

/** La cloche vient d'être ouverte : tout ce qu'elle liste est lu, ce qu'elle ne liste plus est oublié. */
export function withBellRead(alerts: readonly GroupAlert[]): BellSeen {
  return Object.fromEntries(bellAlerts(alerts).map(alert => [alertKey(alert), alert.playedBy.length]));
}

/** Lit ce que le navigateur a retenu de la cloche ; tout ce qui est illisible donne une cloche jamais ouverte. */
export function parseBellSeen(raw: string | null): BellSeen {
  if (raw === null) return {};
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return {};
    return Object.fromEntries(Object.entries(value).filter(([, count]) => Number.isFinite(count))) as BellSeen;
  } catch {
    return {};
  }
}

/** Un membre dans le détail d'un défi : « a joué » (avec son score) ou « pas encore » ; jamais « en cours ». */
export interface GroupMemberProgress {
  readonly pseudo: string;
  readonly played: boolean;
  readonly score: number | null;
  readonly isMe: boolean;
}

/** Le détail d'un défi de groupe, le même pour tout membre : `members` est `null` tant que le joueur n'a pas fini sa propre partie (seul le nombre de joueurs se lit). */
export interface GroupChallengeDetail {
  readonly groupName: string;
  readonly expiresAt: Date;
  readonly endedAt: Date | null;
  readonly isActive: boolean;
  /** C'est le défi que le joueur a envoyé : lui seul peut l'annuler, tant qu'il est ouvert. */
  readonly isMine: boolean;
  readonly memberCount: number;
  readonly playedCount: number;
  readonly members: readonly GroupMemberProgress[] | null;
}

/** Les défis terminés regroupés par mois de fin (UTC), dans l'ordre reçu (le plus récent d'abord) : la page « Défis de groupe » de l'Historique. */
export interface GroupMonth {
  /** `aaaa-mm`. */
  readonly key: string;
  /** Le premier jour du mois (UTC), pour le dire dans la langue du joueur. */
  readonly date: Date;
  readonly alerts: readonly GroupAlert[];
}

/** `now` borne la date de fin d'un défi terminé d'office (tout le groupe a joué avant l'échéance : pas de `endedAt`, l'échéance est dans le futur). */
export function groupByMonth(alerts: readonly GroupAlert[], now: Date = new Date()): readonly GroupMonth[] {
  const months: { key: string; date: Date; alerts: GroupAlert[] }[] = [];
  for (const alert of alerts) {
    const ended = endOf(alert, now);
    const key = `${ended.getUTCFullYear()}-${String(ended.getUTCMonth() + 1).padStart(2, '0')}`;
    const month = months.find(m => m.key === key);
    if (month) month.alerts.push(alert);
    else months.push({ key, date: new Date(Date.UTC(ended.getUTCFullYear(), ended.getUTCMonth(), 1)), alerts: [alert] });
  }
  return months;
}
