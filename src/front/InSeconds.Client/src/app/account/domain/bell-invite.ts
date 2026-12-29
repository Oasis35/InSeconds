import { NotificationStatus } from './notifications';

/** La partie terminée à partir de laquelle la cloche invite à activer les notifications. */
export const INVITE_AFTER_GAMES = 3;

/** Le point ambre de la cloche : rien n'est activé, le joueur est un habitué, et il n'a pas encore ouvert la cloche pour le voir. */
export function invitesToNotifications(state: { readonly status: NotificationStatus; readonly gamesPlayed: number; readonly seen: boolean }): boolean {
  return isOff(state.status) && !state.seen && state.gamesPlayed >= INVITE_AFTER_GAMES;
}

/** Pas activées, mais activables (sur iPhone, une fois l'appli installée). */
export function isOff(status: NotificationStatus): boolean {
  return status === 'off' || status === 'needs-install';
}
