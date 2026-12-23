/** Ce qu'un indice révèle : la décennie (premier millésime), le pays de l'artiste, ses initiales ou celles du titre. */
export type HintFactKind = 'decade' | 'country' | 'artist_initials' | 'title_initials';

export interface HintFact {
  readonly kind: HintFactKind;
  /** `1990` pour la décennie des années 90 ; `SE` (code ISO) pour un pays ; `D. P.` pour des initiales. */
  readonly value: string;
}

/** L'indice pris sur un morceau : son niveau (figé à la prise) et ce qu'il révèle. */
export interface RoundHint {
  readonly level: number;
  readonly facts: readonly HintFact[];
}

/**
 * Ce que le bouton annonce avant la prise : le niveau d'indice que l'écoute choisie ouvre (1 décennie, 2 artiste : pays et initiales, 3 initiales du
 * titre, 4 tout) ; 0 tant que le premier seuil n'est pas atteint. Le serveur décide du niveau réel d'après l'écoute qu'il a vue : ceci ne sert
 * qu'à nommer le bouton.
 */
export function hintLevelAt(unlockSeconds: readonly number[], seconds: number): number {
  let level = 0;
  unlockSeconds.forEach((threshold, index) => {
    if (seconds >= threshold) level = index + 1;
  });
  return level;
}

/** Le premier seuil d'écoute (« Indice dès 1 s ») ; `null` sans seuil. */
export function firstHintSeconds(unlockSeconds: readonly number[]): number | null {
  return unlockSeconds.length > 0 ? unlockSeconds[0] : null;
}

/** Ce que le serveur répond à une demande d'indice : l'indice et le stock restant, ou un refus attendu (pas encore d'indice à cette écoute, plus d'indice dans le défi). */
export type HintOutcome =
  | { readonly kind: 'ok'; readonly hint: RoundHint; readonly hintsRemaining: number }
  | { readonly kind: 'locked' }
  | { readonly kind: 'limit' }
  | { readonly kind: 'error' };

/**
 * La décennie à écrire : `1990` donne « 90 » en français (« Années 90 ») et `1990s` en anglais ; à partir de 2000, le millésime en entier
 * (« Années 2000 »). Le serveur envoie le premier millésime, jamais un texte : la mise en forme est celle de la langue.
 */
export function decadeLabel(decade: string): { readonly year: number; readonly short: string } {
  const year = Number.parseInt(decade, 10);
  return { year, short: year >= 2000 ? String(year) : String(year % 100).padStart(2, '0') };
}

/** Pourquoi une demande d'indice n'a rien donné : « pas encore » (écoute sous le premier seuil) ou une erreur d'envoi. */
export type HintError = 'locked' | 'error';
