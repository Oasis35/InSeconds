import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  ArchiveDayResponse, ArchiveMeResponse, DailyClient, HintResponse, DailyHistoryResponse, DailySettingsResponse, EarProfileResponse, ReplayResponse, WeekReviewResponse, GuessBucketResponse, ResumedAnswer, StartSessionResponse, StreakResponse, SubmitAnswerResponse, TodayResponse,
  TodayStatsResponse,
} from '../../api/daily/api.generated';
import { toAppError } from '../../core/errors/app-error';
import { retrySubmission } from '../../core/errors/retry-submission';
import {
  AnswerToSend, AnsweredTrack, DailySettings, SubmitOutcome, DailyToday, DayStats, GuessBucket, StartOutcome, StartedSession, TodayState,
} from '../domain/daily';
import { RoundHint, HintFactKind, HintOutcome } from '../../gameplay/domain/hint';
import { Streak } from '../domain/streak';
import { GroupWeek } from '../domain/group-week';
import { ArchiveDay, ArchiveMe } from '../domain/archive';
import { DailyHistory, HistoryDayState, emptyHistory } from '../domain/history';
import { ReplayFilter, ReplayPage } from '../domain/replay';
import { EarProfile, ProfilePeriod } from '../domain/ear-profile';
import { WeekReview } from '../domain/week-review';

/** Des réponses d'erreur que le jeu connaît : refus du démarrage (la partie est finie, pas de défi). */
const ALREADY_PLAYED = 'daily.already_played';
const ABANDONED = 'daily.abandoned';
const NO_CHALLENGE = 'daily.no_challenge';
const ADMIN_FORCED_TRACKS = 'daily.admin_forced_tracks';
/** Refus d'un indice : écoute sous le premier seuil, ou tous les indices du défi pris. */
const HINT_LOCKED = 'daily.hint_locked';
const HINT_LIMIT_REACHED = 'daily.hint_limit_reached';
/** Les réponses de ce jour ne sont pas publiées (le jour même, un jour sans défi, une date mal écrite). */
const ARCHIVE_NOT_AVAILABLE = 'daily.archive_not_available';

/**
 * Adaptateur de l'API du module Daily : seule porte d'entrée vers le client généré (`api/daily`). Il rend des types du domaine
 * (dates en texte, `null` plutôt que `undefined`) et des promesses ; les erreurs sont celles du client (`toAppError` sait les lire). Fourni par
 * la route `/daily` (`provideDailyApi`), avec le client qui y lit son adresse.
 */
@Injectable()
export class DailyApi {
  private readonly client = inject(DailyClient);

  async today(): Promise<DailyToday> {
    return toToday(await firstValueFrom(this.client.getToday()));
  }

  async settings(): Promise<DailySettings> {
    return toSettings(await firstValueFrom(this.client.getDailySettings()));
  }

  /** Démarre la partie du jour, ou la reprend ; les refus du jeu (déjà jouée, abandonnée, pas de défi) sont des issues, pas des erreurs. */
  async start(): Promise<StartOutcome> {
    try {
      return { kind: 'ok', session: toSession(await firstValueFrom(this.client.startSession())) };
    } catch (error) {
      const { code } = await toAppError(error);
      if (code === ALREADY_PLAYED) return { kind: 'already_played', abandoned: false };
      if (code === ABANDONED) return { kind: 'already_played', abandoned: true };
      if (code === NO_CHALLENGE) return { kind: 'no_challenge' };
      if (code === ADMIN_FORCED_TRACKS) return { kind: 'admin_locked' };
      return { kind: 'error' };
    }
  }

  /**
   * Prend l'indice du morceau en cours : le serveur en choisit le niveau d'après l'écoute qu'il a vue. Les refus attendus sont des issues, pas des erreurs.
   */
  async requestHint(sessionId: number, position: number): Promise<HintOutcome> {
    try {
      const response = await firstValueFrom(this.client.requestHint(sessionId, { position }));
      return { kind: 'ok', hint: toHint(response), hintsRemaining: response.hintsRemaining };
    } catch (error) {
      const { code } = await toAppError(error);
      if (code === HINT_LOCKED) return { kind: 'locked' };
      if (code === HINT_LIMIT_REACHED) return { kind: 'limit' };
      return { kind: 'error' };
    }
  }

  /** Pose le plus long palier écouté sur le morceau en cours : le serveur fixe le plancher anti-triche (piège 35). */
  async updateListening(sessionId: number, position: number, listenedSeconds: number): Promise<void> {
    await firstValueFrom(this.client.updateListening(sessionId, { position, listenedSeconds }));
  }

  /**
   * Envoie la réponse. Une coupure réseau ou une erreur serveur est retentée (2 fois, 1 s d'écart) : sans enregistrement, la partie ne se
   * termine jamais côté serveur. Une erreur applicative (4xx : déjà répondu, palier trop court) remonte tout de suite (piège 32).
   */
  async submitAnswer(sessionId: number, answer: AnswerToSend): Promise<SubmitOutcome> {
    const body = {
      position: answer.position,
      listenedSeconds: answer.listenedSeconds,
      wasExtended: answer.wasExtended,
      artist: answer.artist ?? undefined,
      title: answer.title ?? undefined,
      keepFound: answer.keepFound,
    };
    const request = this.client.submitAnswer(sessionId, body).pipe(
      retrySubmission(),
    );
    const response = await firstValueFrom(request);
    return response.retry ? { kind: 'retry', artistFound: response.artistCorrect, titleFound: response.titleCorrect } : { kind: 'answered', answered: toAnswered(answer.position, response), nextPreviewUrl: response.nextPreviewUrl ?? null };
  }

  async abandon(sessionId: number): Promise<void> {
    await firstValueFrom(this.client.abandonSession(sessionId));
  }

  async stats(): Promise<DayStats> {
    return toStats(await firstValueFrom(this.client.getTodayStats()));
  }

  /** Les jours dont les réponses sont publiées, du plus récent (la veille) au plus ancien. */
  async archiveDates(): Promise<string[]> {
    const { dates } = await firstValueFrom(this.client.getArchiveIndex());
    return dates.map(toDateText).filter((d): d is string => d !== null);
  }

  /** Les réponses d'un jour passé ; `null` s'il n'est pas publié (jamais une erreur). */
  async archiveDay(date: string): Promise<ArchiveDay | null> {
    try {
      return toArchiveDay(await firstValueFrom(this.client.getArchiveDay(date)));
    } catch (error) {
      if ((await toAppError(error)).code === ARCHIVE_NOT_AVAILABLE) return null;
      throw error;
    }
  }

  /** Ce que le navigateur courant (compte ou invité) a fait ce jour-là ; ne crée jamais de joueur. */
  async myArchiveDay(date: string): Promise<ArchiveMe> {
    return toArchiveMe(await firstValueFrom(this.client.getMyArchiveDay(date)));
  }

  /** Une adresse neuve pour l'extrait d'un morceau d'un jour passé (elle expire en 15 min, piège 14) ; `null` si Deezer n'en a pas. */
  async archivePreviewUrl(date: string, position: number): Promise<string | null> {
    return (await firstValueFrom(this.client.getArchivePreview(date, position))).previewUrl ?? null;
  }

  /**
   * Le calendrier d'un mois du joueur (`aaaa-mm` ; le mois en cours sans mois) et ses chiffres. Un navigateur que le serveur ne connaît pas encore
   * (401) n'a rien joué : un historique vide, pas une erreur.
   */
  async history(month: string | null): Promise<DailyHistory> {
    try {
      return toHistory(await firstValueFrom(this.client.getDailyHistory(month ?? undefined)));
    } catch (error) {
      if ((await toAppError(error)).status === 401) return emptyHistory(month ?? '');
      throw error;
    }
  }

  /** « À réécouter » : une page de ses morceaux ratés (avant `before`, tous sans) ; 401 : rien. */
  async replay(filter: ReplayFilter, before: string | null): Promise<ReplayPage> {
    try {
      return toReplay(await firstValueFrom(this.client.getReplayTracks(filter, before ?? undefined)));
    } catch (error) {
      if ((await toAppError(error)).status === 401) return { days: [], nextBefore: null, allCount: 0, noneCount: 0, halfCount: 0 };
      throw error;
    }
  }

  /** Le bilan de sa semaine passée (lundi au dimanche) ; 401 : `null` (rien joué). */
  async weekReview(): Promise<WeekReview | null> {
    try {
      return toWeekReview(await firstValueFrom(this.client.getWeekReview()));
    } catch (error) {
      if ((await toAppError(error)).status === 401) return null;
      throw error;
    }
  }

  /** Ses rangs de la semaine passée dans ses groupes ; 401 : `null`. */
  async groupWeek(): Promise<GroupWeek | null> {
    try {
      const response = await firstValueFrom(this.client.getGroupWeek());
      return { weekStart: toDateText(response.weekStart) ?? '', groups: response.groups.map(g => ({ group: g.group, winners: g.winners, tied: g.tied, rank: g.rank })) };
    } catch (error) {
      if ((await toAppError(error)).status === 401) return null;
      throw error;
    }
  }

  /** Son profil d'oreille sur une période ; 401 : `null` (rien joué). */
  async earProfile(period: ProfilePeriod): Promise<EarProfile | null> {
    try {
      return toEarProfile(await firstValueFrom(this.client.getEarProfile(period)));
    } catch (error) {
      if ((await toAppError(error)).status === 401) return null;
      throw error;
    }
  }
}

/** `aaaa-mm-jj` : le client annonce une `Date` mais le JSON livre un texte (et l'adaptateur ne doit pas dépendre du fuseau du navigateur). */
function toDateText(value: unknown): string | null {
  if (typeof value === 'string') return value.slice(0, 10);
  return value instanceof Date ? value.toISOString().slice(0, 10) : null;
}

function toStreak(streak: StreakResponse): Streak {
  return {
    status: streak.status === 'protected' || streak.status === 'broken' ? streak.status : 'active',
    streak: streak.streak,
    freezes: streak.freezes,
    maxFreezes: streak.maxFreezes,
    freezeEveryDays: streak.freezeEveryDays,
    nextFreezeInDays: streak.nextFreezeInDays ?? null,
    missedDays: streak.missedDays,
    lostStreak: streak.lostStreak ?? null,
    lastPlayedDate: toDateText(streak.lastPlayedDate),
  };
}

function toToday(today: TodayResponse): DailyToday {
  return {
    state: today.state as TodayState,
    tracksCount: today.tracksCount,
    completedCount: today.completedCount,
    streak: toStreak(today.streak),
    completedGames: today.completedGames,
    bestScore: today.bestScore ?? null,
    yesterdayMedian: today.yesterdayMedian ?? null,
    recap: today.recap
      ? {
          yesterdayScore: today.recap.yesterdayScore ?? null,
          averageScore: today.recap.averageScore ?? null,
          weekGames: today.recap.weekGames,
          weekFirstStepFound: today.recap.weekFirstStepFound,
        }
      : null,
  };
}

function toHint(hint: HintResponse): RoundHint {
  return { level: hint.level, facts: hint.facts.map(f => ({ kind: f.kind as HintFactKind, value: f.value })) };
}

function toSettings(settings: DailySettingsResponse): DailySettings {
  return {
    tracksPerChallenge: settings.tracksPerChallenge,
    allowedDurationsSeconds: settings.allowedDurationsSeconds,
    durationScores: settings.durationScores.map(d => ({ seconds: d.seconds, score: d.score })),
    retryScorePercent: settings.retryScorePercent,
    hintsPerChallenge: settings.hintsPerChallenge,
    hintUnlockSeconds: settings.hintUnlockSeconds,
  };
}

const toBuckets = (buckets: readonly GuessBucketResponse[]): GuessBucket[] =>
  buckets.map(b => ({ durationSeconds: b.durationSeconds, count: b.count }));

function toAnswered(position: number, r: SubmitAnswerResponse): AnsweredTrack {
  return {
    position,
    artistCorrect: r.artistCorrect,
    titleCorrect: r.titleCorrect,
    score: r.score,
    listenedSeconds: r.listenedSeconds,
    correctArtist: r.correctArtist,
    correctTitle: r.correctTitle,
    deezerTrackId: r.deezerTrackId,
    coverUrl: r.coverUrl ?? null,
    averageSecondsWhenCorrect: r.averageSecondsWhenCorrect ?? null,
    distribution: toBuckets(r.guessTimeDistribution),
    notFoundCount: r.notFoundCount,
  };
}

function toResumed(a: ResumedAnswer): AnsweredTrack {
  return {
    position: a.position,
    artistCorrect: a.artistCorrect,
    titleCorrect: a.titleCorrect,
    score: a.score,
    listenedSeconds: a.listenedSeconds,
    correctArtist: a.correctArtist,
    correctTitle: a.correctTitle,
    deezerTrackId: a.deezerTrackId,
    coverUrl: a.coverUrl ?? null,
    // La reprise ne redonne pas les chiffres des autres joueurs : le récap les lit dans les statistiques du jour.
    averageSecondsWhenCorrect: null,
    distribution: [],
    notFoundCount: 0,
  };
}

function toSession(r: StartSessionResponse): StartedSession {
  return {
    sessionId: r.sessionId,
    tracks: r.tracks.map(t => ({ position: t.position, previewUrl: t.previewUrl ?? null, waveform: t.waveform ?? null })),
    streak: toStreak(r.streak),
    isResuming: r.isResuming,
    nextPosition: r.nextPosition,
    completedAnswers: r.completedAnswers.map(toResumed),
    hintsRemaining: r.hintsRemaining,
    currentTrack: r.currentTrack
      ? {
          position: r.currentTrack.position,
          listenedSeconds: r.currentTrack.listenedSeconds,
          failedAttempts: r.currentTrack.failedAttempts ?? 0,
          artistFound: r.currentTrack.artistFound ?? false,
          failedSeconds: r.currentTrack.failedSeconds ?? null,
          titleFound: r.currentTrack.titleFound ?? false,
          hint: r.currentTrack.hint ? toHint(r.currentTrack.hint) : null,
        }
      : null,
  };
}

function toStats(s: TodayStatsResponse): DayStats {
  return {
    yourScore: s.yourScore ?? null,
    medianScore: s.medianScore,
    totalPlayers: s.totalPlayers,
    currentStreak: s.currentStreak,
    tracks: s.tracks.map(t => ({
      position: t.position,
      artist: t.artist,
      title: t.title,
      releaseYear: t.releaseYear ?? null,
      deezerTrackId: t.deezerTrackId,
      coverUrl: t.coverUrl ?? null,
      averageSecondsWhenCorrect: t.averageSecondsWhenCorrect ?? null,
      artistCorrect: t.artistCorrect ?? null,
      titleCorrect: t.titleCorrect ?? null,
      listenedSeconds: t.listenedSeconds ?? null,
      score: t.score ?? null,
      distribution: toBuckets(t.guessTimeDistribution),
      notFoundCount: t.notFoundCount,
    })),
    freezesUsed: s.freezesUsed,
    freezeMilestone: s.freezeMilestone,
    minScore: s.minScore ?? null,
    maxScore: s.maxScore ?? null,
    maxPossibleScore: s.maxPossibleScore,
    scoreDistribution: s.scoreDistribution.map(b => ({ minScore: b.minScore, maxScore: b.maxScore, count: b.count })),
    betterThanPercent: s.betterThanPercent ?? null,
    abandonedScore: s.abandonedScore ?? null,
    history: s.history
      ? {
          fastestSeconds: s.history.fastestSeconds ?? null,
          fastestFoundPercent: s.history.fastestFoundPercent ?? null,
          previousGames: s.history.previousGames,
          previousBestScore: s.history.previousBestScore ?? null,
          previousAverageScore: s.history.previousAverageScore ?? null,
        }
      : null,
  };
}

function toArchiveDay(day: ArchiveDayResponse): ArchiveDay {
  return {
    date: toDateText(day.date) ?? '',
    previousDate: toDateText(day.previousDate),
    nextDate: toDateText(day.nextDate),
    hasStats: day.hasStats,
    medianScore: day.medianScore ?? null,
    minScore: day.minScore ?? null,
    maxScore: day.maxScore ?? null,
    maxPossibleScore: day.maxPossibleScore,
    scoreDistribution: day.scoreDistribution.map(b => ({ minScore: b.minScore, maxScore: b.maxScore, percent: b.percent })),
    tracks: day.tracks.map(t => ({
      position: t.position,
      artist: t.artist,
      title: t.title,
      releaseYear: t.releaseYear ?? null,
      deezerTrackId: t.deezerTrackId,
      coverUrl: t.coverUrl ?? null,
      artistFoundPercent: t.artistFoundPercent ?? null,
      titleFoundPercent: t.titleFoundPercent ?? null,
      guessSteps: t.guessSteps.map(s => ({ durationSeconds: s.durationSeconds, percent: s.percent })),
      notFoundPercent: t.notFoundPercent ?? null,
    })),
  };
}

function toArchiveMe(me: ArchiveMeResponse): ArchiveMe {
  return {
    played: me.played,
    score: me.score ?? null,
    betterThanPercent: me.betterThanPercent ?? null,
    answers: me.answers.map(a => ({
      position: a.position, artistCorrect: a.artistCorrect, titleCorrect: a.titleCorrect, listenedSeconds: a.listenedSeconds, score: a.score,
    })),
  };
}

function toHistory(history: DailyHistoryResponse): DailyHistory {
  return {
    month: history.month,
    previousMonth: history.previousMonth ?? null,
    nextMonth: history.nextMonth ?? null,
    days: history.days.map(d => ({
      date: toDateText(d.date) ?? '',
      state: d.state as HistoryDayState,
      score: d.score ?? null,
      maxPossibleScore: d.maxPossibleScore,
    })),
    monthPlayedCount: history.monthPlayedCount,
    monthPublishedCount: history.monthPublishedCount,
    monthAverageScore: history.monthAverageScore ?? null,
    monthBestScore: history.monthBestScore ?? null,
  };
}

function toWeekReview(review: WeekReviewResponse): WeekReview {
  return {
    weekStart: toDateText(review.weekStart) ?? '',
    days: review.days.map(d => ({ date: toDateText(d.date) ?? '', score: d.score ?? null })),
    maxPossibleScore: review.maxPossibleScore,
    playedCount: review.playedCount,
    averageScore: review.averageScore ?? null,
    bestDay: toDateText(review.bestDay),
    bestScore: review.bestScore ?? null,
    bestTrack: review.bestTrack
      ? { date: toDateText(review.bestTrack.date) ?? '', artist: review.bestTrack.artist, title: review.bestTrack.title, score: review.bestTrack.score }
      : null,
  };
}

function toReplay(page: ReplayResponse): ReplayPage {
  return {
    days: page.days.map(d => ({
      date: toDateText(d.date) ?? '',
      tracks: d.tracks.map(t => ({
        position: t.position, artist: t.artist, title: t.title, deezerTrackId: t.deezerTrackId, coverUrl: t.coverUrl ?? null,
        artistCorrect: t.artistCorrect, titleCorrect: t.titleCorrect,
      })),
    })),
    nextBefore: toDateText(page.nextBefore),
    allCount: page.allCount,
    noneCount: page.noneCount,
    halfCount: page.halfCount,
  };
}

function toEarProfile(p: EarProfileResponse): EarProfile {
  return {
    period: p.period as ProfilePeriod,
    points: p.points.map(x => ({ start: toDateText(x.start) ?? '', average: x.average ?? null, playersAverage: x.playersAverage ?? null, games: x.games })),
    averageScore: p.averageScore ?? null,
    trendPercent: p.trendPercent ?? null,
    gamesPlayed: p.gamesPlayed,
    bestScore: p.bestScore ?? null,
    bestStreak: p.bestStreak,
    firstStepSeconds: p.firstStepSeconds,
    firstStepFound: p.firstStepFound,
    steps: p.steps.map(s => ({ seconds: s.seconds, percent: s.percent, playersPercent: s.playersPercent ?? null })),
    notFoundPercent: p.notFoundPercent ?? null,
    playersNotFoundPercent: p.playersNotFoundPercent ?? null,
    artistFoundPercent: p.artistFoundPercent ?? null,
    titleFoundPercent: p.titleFoundPercent ?? null,
    playersArtistFoundPercent: p.playersArtistFoundPercent ?? null,
    playersTitleFoundPercent: p.playersTitleFoundPercent ?? null,
    countries: p.countries.map(c => ({ country: c.country, percent: c.percent })),
  };
}
