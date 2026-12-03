import { ChallengeStats, ChallengeTrackStats } from './challenge';
import { DayKpis } from './dashboard';
import { isSmallSample } from './pool-track';
import { JobLastRun } from './job';
import { NextChallenge, nextChallengeState } from './system';

const DAY_MS = 86_400_000;

/** Le dernier jour figé en base : J-2 (la veille et le jour même restent en direct, piège 18). */
export function lastFrozenDay(now: Date): string {
  return new Date(now.getTime() - 2 * DAY_MS).toISOString().slice(0, 10);
}

/** Ce jour doit être lu dans la photo figée (J-2 et avant). */
export function isFrozenDay(day: string, now: Date): boolean {
  return day <= lastFrozenDay(now);
}

/**
 * Les chiffres d'un jour figé viennent de sa photo (`challenge_day_stats`), pas d'une lecture en direct : un effacement RGPD ne doit pas
 * faire diverger l'écran du tableau des défis. Sans photo (jour en direct, ou pas encore figé), les chiffres du direct restent. Les
 * « nouveaux » et les habitués ne sont pas dans la photo : ils restent ceux du direct.
 */
export function kpisFromPhoto(kpis: DayKpis, challenge: ChallengeStats | null): DayKpis {
  if (!challenge?.computedAt) return kpis;
  const total = challenge.playerCount + challenge.pendingCount + challenge.abandonedCount + challenge.expiredCount;
  return {
    ...kpis,
    completedCount: challenge.playerCount,
    abandonedCount: challenge.abandonedCount,
    expiredCount: challenge.expiredCount,
    pendingCount: challenge.pendingCount,
    totalSessions: total,
    completionRate: total === 0 ? 0 : Math.round((challenge.playerCount / total) * 1000) / 10,
    medianScore: challenge.scoreMedian,
  };
}

export type FunnelStepKey = 'completed' | 'abandoned' | 'unfinished' | 'pending';

export interface FunnelStep {
  readonly key: FunnelStepKey;
  readonly count: number;
  /** Part des parties commencées, en pour cent arrondi ; `null` quand rien n'a été commencé (jamais « 0 % » sans donnée). */
  readonly percent: number | null;
}

/** L'entonnoir d'un jour : les parties commencées, puis leur issue. « En cours » n'existe que pour un jour en direct. */
export interface DayFunnel {
  readonly started: number;
  readonly steps: readonly FunnelStep[];
}

export function dayFunnel(kpis: DayKpis): DayFunnel {
  const started = kpis.completedCount + kpis.abandonedCount + kpis.expiredCount + kpis.pendingCount;
  const share = (count: number): number | null => (started === 0 ? null : Math.round((count / started) * 100));
  const steps: FunnelStep[] = [
    { key: 'completed', count: kpis.completedCount, percent: share(kpis.completedCount) },
    { key: 'abandoned', count: kpis.abandonedCount, percent: share(kpis.abandonedCount) },
    { key: 'unfinished', count: kpis.expiredCount, percent: share(kpis.expiredCount) },
  ];
  if (kpis.pendingCount > 0) steps.push({ key: 'pending', count: kpis.pendingCount, percent: share(kpis.pendingCount) });
  return { started, steps };
}

/** Un morceau du jour dans le classement par difficulté. */
export interface RankedTrack {
  readonly track: ChallengeTrackStats;
  /** Part des réponses où l'artiste ou le titre est trouvé ; `null` sans réponse. */
  readonly successRate: number | null;
  /** Trop peu de réponses pour lire le taux : l'écran le grise. */
  readonly small: boolean;
}

/** Taux de réussite d'un morceau (artiste ou titre trouvé), arrondi ; `null` sans réponse. */
export function successRate(track: ChallengeTrackStats): number | null {
  if (track.totalAnswers === 0) return null;
  return Math.round(((track.totalAnswers - track.notFoundCount) / track.totalAnswers) * 100);
}

/** Les morceaux du jour du plus dur (taux le plus bas) au plus facile ; ceux sans réponse à la fin, dans l'ordre du défi. */
export function rankTracks(tracks: readonly ChallengeTrackStats[]): RankedTrack[] {
  return tracks
    .map(track => ({ track, successRate: successRate(track), small: isSmallSample(track.totalAnswers) }))
    .sort((a, b) => {
      const byPosition = a.track.position - b.track.position;
      if (a.successRate === null && b.successRate === null) return byPosition;
      // Sans réponse, un morceau passe après ceux qui en ont.
      if (a.successRate === null) return 1;
      if (b.successRate === null) return -1;
      return a.successRate - b.successRate || byPosition;
    });
}

/** Sous cette marge, en défis entiers de morceaux en plus, « demain » est prêt mais sans réserve : on propose d'en ajouter. */
const LOW_MARGIN_BELOW_CHALLENGES = 1;

export type TomorrowReadiness =
  | { readonly kind: 'ready'; readonly margin: number; readonly requiredCount: number }
  | { readonly kind: 'low'; readonly margin: number; readonly requiredCount: number }
  | { readonly kind: 'insufficient'; readonly eligibleCount: number; readonly requiredCount: number }
  | { readonly kind: 'retrying'; readonly retryAt: string | null };

/**
 * Demain est-il prêt ? La **marge** est le nombre de morceaux tirables au-delà de ceux du défi : `eligible - required` tant que le défi n'est
 * pas tiré, `eligible` une fois tiré (ses morceaux sont déjà sortis du compte).
 */
export function tomorrowReadiness(next: NextChallenge, runs: readonly JobLastRun[] | null): TomorrowReadiness {
  // Les cas « génération en échec » et « pas assez de morceaux » sont ceux de la ligne du panneau technique : une seule règle.
  const state = nextChallengeState(next, runs);
  if (state.kind !== 'ready') return state;
  const margin = state.generated ? state.eligibleCount : state.eligibleCount - next.requiredCount;
  return { kind: margin < LOW_MARGIN_BELOW_CHALLENGES * next.requiredCount ? 'low' : 'ready', margin, requiredCount: next.requiredCount };
}
