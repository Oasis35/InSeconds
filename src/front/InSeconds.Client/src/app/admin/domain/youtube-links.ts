import { VideoDetail } from './videos';

const YOUTUBE = 'https://www.youtube.com';

/** L'adresse de la vidéo sur YouTube (ouverte dans un nouvel onglet). */
export function youtubeWatchUrl(videoId: string): string {
  return `${YOUTUBE}/watch?v=${encodeURIComponent(videoId)}`;
}

/** La recherche « artiste titre » sur YouTube, construite côté navigateur : le texte n'est jamais envoyé à notre API. */
export function youtubeSearchUrl(artist: string, title: string): string {
  return `${YOUTUBE}/results?search_query=${encodeURIComponent(`${artist} ${title}`)}`;
}

/** Les vues en entier, avec le séparateur de la langue (« 1 234 567 »), jamais abrégées (« 1,2 M »). */
export function formatViews(views: number, locale: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(views);
}

/** La valeur lue date de la veille ou d'avant : l'étiquette « valeur de la veille » s'affiche. */
export function isStaleVideo(video: Pick<VideoDetail, 'stale'>): boolean {
  return video.stale;
}
