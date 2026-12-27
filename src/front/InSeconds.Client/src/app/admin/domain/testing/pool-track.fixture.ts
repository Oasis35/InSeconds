import { ModeUsage, PoolTrack } from '../pool-track';

/**
 * Un morceau du pool pour les tests. `usageCount` et `unlockDate` décrivent l'usage du Daily (une entrée
 * `daily` dans `usages` dès que le morceau a servi ou est au défi du jour) ; `usedByMode` déclare le morceau joué par un autre mode, sans apparition.
 */
export type PoolTrackFixture = Partial<PoolTrack> & {
  readonly usageCount?: number;
  readonly unlockDate?: string | null;
  readonly usedByMode?: boolean;
  /** Réponses du Daily et réponses trouvées (taux « Trouvé »). */
  readonly answers?: readonly [answered: number, found: number];
};

export function poolTrack(overrides: PoolTrackFixture = {}): PoolTrack {
  const { usageCount, unlockDate, usedByMode, answers, ...own } = overrides;
  const inToday = own.inCurrentChallenge ?? false;
  const dailyPlayed = (usageCount ?? 0) > 0 || inToday;
  const daily: ModeUsage[] = dailyPlayed
    ? [{ mode: 'daily', unlockDate: unlockDate ?? null,
      answerCount: answers?.[0] ?? 0, foundCount: answers?.[1] ?? 0 }]
    : [];
  const usages = own.usages ?? daily;
  return {
    id: 1, deezerTrackId: 1000, artist: 'Artiste', title: 'Titre', releaseYear: null, preview: 'available', previewMissingSince: null, isDisabled: false,
    isUsed: usages.length > 0 || (usedByMode ?? false), usages, genres: [], themeIds: [], altTitles: [], feedback: null, heard: null, inCurrentChallenge: inToday, ...own,
  };
}
