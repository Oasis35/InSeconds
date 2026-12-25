import { NotificationStatus } from './notifications';

/** Ce que le navigateur retient du panneau : combien de fois il a été montré, et le jour de la dernière. */
export interface PromptMemory {
  readonly count: number;
  readonly shownOn: string;
}

/** La partie terminée à partir de laquelle le panneau se propose. */
export const PROMPT_AFTER_GAMES = 3;

/** « Plus tard » le ramène une seule fois, ce nombre de jours après. */
export const PROMPT_AGAIN_DAYS = 14;

/** Faut-il montrer « Activer les notifications ? » maintenant ? `today` est le jour de jeu (`aaaa-mm-jj`). */
export function shouldPrompt(state: {
  readonly status: NotificationStatus;
  readonly gamesPlayed: number;
  readonly memory: PromptMemory | null;
  readonly today: string;
}): boolean {
  const { status, gamesPlayed, memory, today } = state;
  if ((status !== 'off' && status !== 'needs-install') || gamesPlayed < PROMPT_AFTER_GAMES) return false;
  if (memory === null) return true;
  return memory.count < 2 && Date.parse(today) - Date.parse(memory.shownOn) >= PROMPT_AGAIN_DAYS * 24 * 60 * 60 * 1000;
}

/** La mémoire relue du navigateur ; `null` si elle manque ou ne se lit pas. */
export function parsePromptMemory(raw: string | null): PromptMemory | null {
  if (raw === null) return null;
  try {
    const value = JSON.parse(raw) as Partial<PromptMemory>;
    return typeof value.count === 'number' && typeof value.shownOn === 'string' ? { count: value.count, shownOn: value.shownOn } : null;
  } catch {
    return null;
  }
}
