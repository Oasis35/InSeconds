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

/** La durée d'un clip, « 4:18 » (ou « 1:02:05 » au-delà d'une heure) ; vide quand YouTube ne la donne pas. */
export function formatClipDuration(seconds: number | null): string {
  if (seconds === null) return '';
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** L'heure de lecture dans la langue de l'interface : « 14 h 05 » en français, « 2:05 PM » en anglais. */
export function formatReadTime(date: Date, locale: string): string {
  if (locale.startsWith('fr')) return `${date.getHours()} h ${String(date.getMinutes()).padStart(2, '0')}`;
  return new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(date);
}
