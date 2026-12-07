/** Un groupe entre amis dont le joueur est membre. */
export interface Group {
  readonly id: number;
  readonly name: string;
  /** Le code du lien d'invitation (8 caractères). */
  readonly inviteCode: string;
  readonly memberCount: number;
  readonly maxMembers: number;
  readonly isOwner: boolean;
}

/** Les groupes du joueur et le nombre qu'il peut avoir. */
export interface MyGroups {
  readonly groups: readonly Group[];
  readonly maxGroups: number;
}

/** Ce qu'un lien d'invitation montre avant de rejoindre : jamais un pseudo. */
export interface Invitation {
  readonly groupName: string;
  readonly memberCount: number;
  readonly maxMembers: number;
  readonly isFull: boolean;
  readonly alreadyMember: boolean;
}

/** Le nom d'un groupe : mêmes caractères qu'un pseudo ; la longueur maximale est un réglage du serveur, qui tranche. */
export const GROUP_NAME_MIN = 3;
export const GROUP_NAME_MAX = 40;
const GROUP_NAME_PATTERN = /^[\p{L}\p{N} _.-]+$/u;

export function isGroupNameValid(name: string): boolean {
  const trimmed = name.trim();
  return trimmed.length >= GROUP_NAME_MIN && trimmed.length <= GROUP_NAME_MAX && GROUP_NAME_PATTERN.test(trimmed);
}

/** Un code d'invitation tel qu'il s'écrit dans un lien : 8 lettres ou chiffres. */
export function isInviteCode(value: string | null | undefined): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9]{8}$/.test(value);
}

/** Le lien qui fait rejoindre un groupe. */
export const groupInviteUrl = (appUrl: string, inviteCode: string): string => `${appUrl}/ranking/join/${inviteCode}?utm_source=share`;

/** L'initiale affichée dans la pastille d'un membre. */
export const initialOf = (pseudo: string): string => (pseudo.trim()[0] ?? '?').toUpperCase();

/** La teinte (de 1 à 4) de la pastille d'un pseudo : toujours la même pour le même pseudo, sans autre sens que de les distinguer. */
export function avatarOf(pseudo: string): 1 | 2 | 3 | 4 {
  let sum = 0;
  for (const char of pseudo.trim().toLowerCase()) sum += char.codePointAt(0) ?? 0;
  return ((sum % 4) + 1) as 1 | 2 | 3 | 4;
}

/**
 * Le groupe à montrer parmi les miens : celui qu'on préfère (le dernier regardé, ou celui de l'adresse) s'il en est encore un, sinon le premier ;
 * `null` sans groupe. La même règle pour le classement et la carte amis de l'accueil.
 */
export function preferredGroupId(groupIds: readonly number[], preferredId: number | null): number | null {
  if (preferredId !== null && groupIds.includes(preferredId)) return preferredId;
  return groupIds[0] ?? null;
}
