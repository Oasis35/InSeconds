import { TrackResultRow } from '../../../gameplay/ui/track-results-list/track-results-list.component';
import { PlayAnswer } from '../../domain/play';

/** Les lignes du détail d'une partie finie : un défi sur playlist n'a ni histogramme ni moyenne des autres joueurs, donc aucune ligne n'ouvre de graphique. */
export function rowsOfAnswers(answers: readonly PlayAnswer[]): TrackResultRow[] {
  return answers.map(a => ({
    position: a.position,
    artist: a.correctArtist,
    title: a.correctTitle,
    coverUrl: a.coverUrl,
    artistCorrect: a.artistCorrect,
    titleCorrect: a.titleCorrect,
    listenedSeconds: a.listenedSeconds,
    averageSecondsWhenCorrect: null,
    score: a.score,
    deezerTrackId: a.deezerTrackId,
    distribution: [],
    notFoundCount: 0,
  }));
}
