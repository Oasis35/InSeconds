/**
 * Ce que le lecteur (`HtmlAudioPort`) remonte de ses échecs et de ses paliers lents ou coupés : des
 * messages courts, cherchés dans Grafana, sans jamais l'adresse de l'extrait.
 */

/** Délai entre l'ordre de lecture et le premier son au-delà duquel le palier est remonté (diagnostic iPhone). */
const SLOW_START_REPORT_MS = 1500;

/** Début du message remonté pour un palier lent à démarrer ou coupé en route : c'est lui qu'on cherche dans Grafana. */
export const AUDIO_STALL_MESSAGE = 'AudioStall';

/** Début du message remonté pour un extrait illisible (retiré par Deezer, signature expirée, réseau) : c'est lui qu'on cherche dans Grafana. */
export const AUDIO_ERROR_MESSAGE = 'AudioError';

const MEDIA_ERROR_NAMES: Readonly<Record<number, string>> = {
  1: 'MEDIA_ERR_ABORTED',
  2: 'MEDIA_ERR_NETWORK',
  3: 'MEDIA_ERR_DECODE',
  4: 'MEDIA_ERR_SRC_NOT_SUPPORTED',
};

/**
 * Le message d'un échec de lecture : l'étape (chargement de l'extrait ou démarrage du son) et ce que
 * le navigateur en dit (code `MediaError` ou nom de l'exception de `play()`). Jamais l'adresse de
 * l'extrait ni le texte libre du navigateur (il peut la citer).
 */
export function describeAudioError(stage: 'chargement' | 'lecture', cause: unknown): string {
  let reason = 'inconnue';
  if (cause instanceof MediaError) reason = MEDIA_ERROR_NAMES[cause.code] ?? `code ${cause.code}`;
  else if (cause instanceof Error) reason = cause.name;
  return `${AUDIO_ERROR_MESSAGE}: ${stage}, ${reason}`;
}

/**
 * Ce que le CDN répond pour un extrait que l'élément audio n'a pas pu charger : `, HTTP 403
 * (text/html)`, ou `, HTTP injoignable (TypeError)` si la requête n'aboutit pas (réseau, CORS,
 * bloqueur). L'élément audio ne donne jamais le statut HTTP : sans lui, un refus du CDN et un
 * fichier illisible se ressemblent (`MEDIA_ERR_SRC_NOT_SUPPORTED`). Un seul octet est demandé ;
 * rien pour une adresse qui n'est pas `http(s)` (tests). Jamais l'adresse dans le résultat.
 */
export async function probePreview(url: string, fetchFn: typeof fetch = (input, init) => fetch(input, init)): Promise<string> {
  if (!/^https?:/.test(url)) return '';
  try {
    const response = await fetchFn(url, { headers: { Range: 'bytes=0-0' }, cache: 'no-store', credentials: 'omit' });
    void response.body?.cancel().catch(() => undefined);
    const type = response.headers.get('content-type')?.split(';')[0].trim() || 'sans type';
    return `, HTTP ${response.status} (${type})`;
  } catch (err) {
    return `, HTTP injoignable (${err instanceof Error ? err.name : 'inconnue'})`;
  }
}

/** Le déroulé réel d'un palier : quand le son est parti, combien de fois il s'est arrêté en route. */
export interface PlaybackTimings {
  startedAt: number;
  firstSoundAt: number | null;
  waitingSince: number | null;
  stalls: number;
  stallMs: number;
}

/**
 * Le message d'un palier lent à démarrer (plus de 1,5 s avant le premier son) ou coupé en route
 * (`waiting` après le début du son) ; `null` si le palier s'est bien passé. Durées arrondies à
 * 100 ms : deux paliers semblables donnent le même message (dédupliqué par la remontée).
 */
export function describeStall(untilSeconds: number, timings: PlaybackTimings, endedAt: number): string | null {
  const startMs = (timings.firstSoundAt ?? endedAt) - timings.startedAt;
  if (timings.stalls === 0 && startMs <= SLOW_START_REPORT_MS) return null;
  const round = (ms: number) => Math.round(ms / 100) * 100;
  const plural = timings.stalls > 1 ? 's' : '';
  const cuts = timings.stalls === 0 ? 'aucune coupure' : `${timings.stalls} coupure${plural} (${round(timings.stallMs)} ms)`;
  return `${AUDIO_STALL_MESSAGE}: palier ${untilSeconds} s, premier son après ${round(startMs)} ms, ${cuts}`;
}
