import { JobState } from './job';
import type { JobTone, SystemAlert } from './system';

/** Un texte que l'API donne dans les deux langues : un passage ajouté côté serveur s'affiche sans traduction à écrire ici. */
export interface LocalizedText {
  readonly fr: string;
  readonly en: string;
}

/** Un passage de la journée (Matin, Soir…), tel que le serveur le déclare. */
export interface NotificationPass {
  readonly key: string;
  readonly name: LocalizedText;
  /** Ce que ses notifications peuvent dire. */
  readonly kinds: readonly LocalizedText[];
  /** L'heure de son dernier passage dû, s'il n'a pas eu lieu (texte ISO). */
  readonly missedAt: string | null;
}

/** Une exécution de l'envoi, planifiée ou lancée à la main. Des totaux, jamais qui a reçu quoi. */
export interface NotificationRun {
  readonly id: string;
  readonly at: string;
  /** La clé et le nom du passage ; `null` si la tâche a été lancée à une heure où rien ne part. */
  readonly pass: string | null;
  readonly name: LocalizedText | null;
  readonly manual: boolean;
  readonly state: JobState | null;
  /** Les totaux ; `null` tant que l'exécution n'a pas réussi. */
  readonly totals: NotificationTotals | null;
}

export interface NotificationTotals {
  readonly sent: number;
  readonly removed: number;
  readonly failed: number;
  /** Les envois, par ce qu'ils disent (nom déjà accordé). */
  readonly kinds: readonly { readonly name: LocalizedText; readonly count: number }[];
}

/** `GET /api/admin/notifications/runs` : les passages de la journée, les exécutions des 7 derniers jours (la plus récente d'abord), la prochaine. */
export interface NotificationHistory {
  readonly passes: readonly NotificationPass[];
  readonly runs: readonly NotificationRun[];
  readonly nextRunAt: string | null;
}

/** Ce que relancer un passage enverrait maintenant. */
export interface RelaunchPreview {
  readonly toSend: number;
  /** Déjà prévenus aujourd'hui : ils ne le sont pas deux fois. */
  readonly alreadySent: number;
}

export function localized(text: LocalizedText, lang: string): string {
  return lang === 'en' ? text.en : text.fr;
}

/** La clé i18n d'un nombre : « 0 échec » en français, « 0 failures » en anglais. */
export function pluralForm(count: number, lang: string): 'one' | 'other' {
  return new Intl.PluralRules(lang).select(count) === 'one' ? 'one' : 'other';
}

/** Des envois ratés dans un passage réussi se signalent (`warn`) sans alerte : un appareil injoignable est courant. */
export function runTone(run: NotificationRun): JobTone {
  if (run.state === 'queued' || run.state === 'processing') return 'running';
  if (run.state === 'failed' || run.state === 'retry_scheduled') return 'error';
  return run.totals && run.totals.failed > 0 ? 'warn' : 'ok';
}

export function isRunning(history: NotificationHistory): boolean {
  return history.runs.some(run => runTone(run) === 'running');
}

const DAY_MS = 24 * 3_600_000;

/** Les exécutions des 24 heures glissantes. */
export function lastDayRuns(runs: readonly NotificationRun[], now: Date): readonly NotificationRun[] {
  return runs.filter(run => now.getTime() - new Date(run.at).getTime() < DAY_MS);
}

/** Une alerte par passage manqué, ou dont la dernière exécution a échoué ; le relancer avec succès la lève. */
export function notificationAlerts({ passes, runs }: NotificationHistory): SystemAlert[] {
  return passes.flatMap(pass => {
    if (pass.missedAt) return [{ key: 'notificationsMissed', name: pass.name }];
    const last = runs.find(run => run.pass === pass.key);
    return last && runTone(last) === 'error' ? [{ key: 'notificationsFailed', name: pass.name }] : [];
  });
}
