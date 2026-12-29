/** Ce que YouTube a rendu d'une vidéo : de quoi la reconnaître avant de la retenir (jamais d'image, jamais de score tiré des vues). */
export interface VideoDetail {
  readonly videoId: string;
  readonly title: string;
  readonly channel: string;
  /** Les vues ; `null` : YouTube ne les donne pas. À montrer en entier. */
  readonly views: number | null;
  readonly durationSeconds: number | null;
  /** La vidéo peut se lire dans notre lecteur (sinon : « Ouvrir sur YouTube » seulement). */
  readonly embeddable: boolean;
  /** Quand YouTube a été lu pour la dernière fois. */
  readonly readAt: Date;
  /** La valeur date de la veille ou d'avant : l'écran le dit (« valeur de la veille »). */
  readonly stale: boolean;
}

/** Les vidéos des candidats : `configured` faux, rien de YouTube à l'écran ; `unavailable`, YouTube n'a pas répondu (les valeurs gardées restent affichées). */
export interface CandidateVideos {
  readonly configured: boolean;
  readonly unavailable: boolean;
  readonly items: readonly { readonly candidateId: number; readonly video: VideoDetail }[];
}

/** Les refus attendus des opérations YouTube : l'écran les dit en une phrase, ce ne sont pas des pannes. */
export type VideoRefusal = 'invalidLink' | 'notFound' | 'unavailable' | 'quotaExceeded' | 'notConfigured';

/** Le résultat d'une opération YouTube : sa valeur, ou un refus attendu. */
export type VideoOutcome<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly refusal: VideoRefusal };

/** L'étape en cours du « Changer la vidéo » d'un candidat : l'aperçu du lien collé, l'erreur à dire, et l'appel qui attend sa fin. */
export interface VideoFlow {
  readonly candidateId: number;
  /** La vidéo du lien vérifié, montrée avant de la retenir ; `null` : rien de vérifié. */
  readonly preview: VideoDetail | null;
  /** La clé de la phrase d'erreur sous le champ ; `null` : rien à dire. */
  readonly errorKey: string | null;
  /** Un appel part ou attend : le bouton correspondant dit « En cours » et tout est grisé. */
  readonly working: 'preview' | 'save' | 'remove' | null;
}

/** Où en est la recherche du clip : une vidéo retenue, plusieurs correspondances (provisoire), introuvable, ou retirée par l'admin. */
export type ClipState = 'found' | 'ambiguous' | 'missing' | 'cleared';

/** Ce que le sas sait du clip d'un candidat : de quoi décider ce que YouTube montre (chiffres de la ligne, bloc, détail). */
export interface ClipInputs {
  /** Où en est la lecture chez Deezer : un clip ne se montre que sur un morceau lu (sauf s'il en a déjà un). */
  readonly status: 'pending' | 'ready' | 'not_found';
  readonly youtubeState: ClipState | null;
  readonly youtubeVideoId: string | null;
}

/** Ce que l'écran sait de YouTube pour ce candidat : le détail lu de la vidéo, et l'état de la lecture des détails. */
export interface ClipContext {
  /** YouTube est branché (clé et interrupteur) : sinon rien de YouTube nulle part. */
  readonly configured: boolean;
  /** Le détail de la vidéo notée ; `null` : pas lu, ou disparue. */
  readonly video: VideoDetail | null;
  /** Des détails sont encore attendus (lecture en cours ou relecture prévue). */
  readonly pending: boolean;
  /** YouTube n'a pas répondu à la dernière lecture. */
  readonly unavailable: boolean;
}

/**
 * Ce que montre YouTube pour un candidat : le seul endroit qui le décide, les chiffres de la ligne, le bloc du panneau et le détail le lisent tous.
 * `found` : une vidéo lue ; `loading` : ses détails arrivent ; `unavailable` : YouTube ne répond pas et les relectures sont épuisées (la vidéo n'est pas pour autant
 * disparue) ; `ambiguous` : plusieurs correspondances, une vidéo provisoire ; `missing` : introuvable ; `gone` : la vidéo notée n'est plus chez YouTube ;
 * `none` : aucune vidéo retenue (jamais cherchée, ou retirée) sur un morceau lu : le bloc existe pour coller un lien, sans rien sur la ligne. `null` : rien de YouTube
 * (pas branché, ou morceau pas encore lu et sans clip).
 */
export type ClipPresentation = 'found' | 'loading' | 'unavailable' | 'ambiguous' | 'missing' | 'gone' | 'none';

export function clipPresentation(clip: ClipInputs, context: ClipContext): ClipPresentation | null {
  if (!context.configured) return null;
  if (clip.youtubeState === 'missing') return 'missing';
  if (clip.youtubeState === 'ambiguous') return 'ambiguous';
  if (clip.youtubeState === 'cleared' || clip.youtubeVideoId === null) return clip.status === 'ready' ? 'none' : null;
  if (context.video !== null) return 'found';
  if (context.pending) return 'loading';
  return context.unavailable ? 'unavailable' : 'gone';
}

/** Le code d'erreur de l'API que dit chaque refus attendu : une seule table, le texte vient de celle des codes d'erreur. */
export const VIDEO_REFUSAL_CODES: Readonly<Record<VideoRefusal, string>> = {
  invalidLink: 'catalogue.youtube_invalid_link',
  notFound: 'catalogue.youtube_video_not_found',
  unavailable: 'catalogue.youtube_unavailable',
  quotaExceeded: 'catalogue.youtube_quota_exceeded',
  notConfigured: 'catalogue.youtube_not_configured',
};

/** Un refus passager (YouTube indisponible, quota épuisé) ne dit rien du lien : l'aperçu reste, pour réessayer. Un verdict stable (lien invalide, vidéo introuvable) l'efface. */
export function isTransientRefusal(refusal: VideoRefusal): boolean {
  return refusal === 'unavailable' || refusal === 'quotaExceeded';
}
