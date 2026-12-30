import { RoundScoring, stakeAt } from './stake';
import { RoundConfig } from './track-round';

/** Les réglages d'un mode dont la manche a besoin : les paliers proposés et le barème (points en jeu, seconde tentative). */
export interface RoundSettings extends RoundScoring {
  readonly allowedDurationsSeconds: readonly number[];
}

/** Ce que la reprise d'une partie rend du morceau en cours : le plancher d'écoute et l'essai déjà raté (pièges 35 et 51). */
export interface ResumedRound {
  readonly listenedSeconds: number;
  readonly failedAttempts: number;
  /** À la seconde tentative : ce qui était juste à la première (le serveur le garde), pour les pastilles. */
  readonly artistFound: boolean;
  readonly titleFound: boolean;
  /** À la seconde tentative : le palier de la première, celui que paie « Garder ma réponse ». */
  readonly failedSeconds?: number | null;
}

export interface RoundConfigInput {
  /** La position du morceau (elle sert d'identité à la manche). */
  readonly position: number;
  /** L'extrait du morceau ; vide ou `null` si Deezer n'en a pas. */
  readonly previewUrl: string | null | undefined;
  /** Où prendre la forme d'onde : `{ waveform }` calculée par l'API, ou `{ waveformInBrowser: true }` quand le mode n'en a pas côté serveur. */
  readonly waveform: Pick<RoundConfig, 'waveform' | 'waveformInBrowser'>;
  readonly settings: RoundSettings;
  /** Le morceau en cours d'une partie reprise, `null` pour un morceau qui démarre. */
  readonly resumed: ResumedRound | null;
  /** L'écoute de ce morceau que l'appareil n'a pas pu dire au serveur (`ListeningMemory`), 0 s'il n'y en a pas. */
  readonly deviceListenedSeconds: number;
  readonly refreshPreviewUrl: () => Promise<string | null>;
}

/**
 * La configuration de la manche d'un morceau, la même pour tous les modes qui ont une partie serveur : paliers et points en jeu, et, à la reprise,
 * le plancher d'écoute et la seconde tentative déjà en cours. Une correction de ces règles (pièges 35 et 51) se fait ici, une fois.
 */
export function roundConfigOf(input: RoundConfigInput): RoundConfig {
  const { settings, resumed } = input;
  // L'écoute de l'appareil se borne au dernier palier : au-delà, plus aucun palier ne serait jouable.
  const deviceListened = Math.min(input.deviceListenedSeconds, Math.max(...settings.allowedDurationsSeconds));
  const listened = Math.max(resumed?.listenedSeconds ?? 0, deviceListened);
  return {
    trackId: input.position,
    previewUrl: input.previewUrl || null,
    ...input.waveform,
    listen: { steps: settings.allowedDurationsSeconds, extendable: true, stake: (seconds, isRetry, found) => stakeAt(settings, seconds, isRetry, found) },
    // Reprise : le plancher d'écoute du morceau en cours, la plus longue écoute que le serveur ou l'appareil connaît (piège 35).
    listenedFloor: listened > 0 ? listened : null,
    failedAttempts: resumed?.failedAttempts ?? 0,
    retryVerdict: resumed && resumed.failedAttempts > 0 ? { artistFound: resumed.artistFound, titleFound: resumed.titleFound } : null,
    keptSeconds: resumed && resumed.failedAttempts > 0 ? (resumed.failedSeconds ?? null) : null,
    refreshPreviewUrl: input.refreshPreviewUrl,
  };
}
