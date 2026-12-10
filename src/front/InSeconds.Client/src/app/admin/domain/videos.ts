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
