import { LostTrack } from './challenge';

/** Un titre d'une playlist qui ne sortira pas dans le jeu ; `canFind` : perdu à la conversion d'une playlist Spotify ou Apple Music, le créateur peut encore le retrouver à la main. */
export interface UnavailableTrack extends LostTrack {
  readonly canFind: boolean;
}

/** Les titres indisponibles d'une playlist, tels que le serveur les connaît sans rien demander à Deezer ni au service d'origine. */
export interface UnavailableTracks {
  /** `null` : le serveur n'a pas la liste sous la main ; on ne sait pas, ce n'est pas « aucun ». */
  readonly tracks: readonly UnavailableTrack[] | null;
  /** Combien de titres a la playlist (dans la part qu'on en lit), `null` si inconnu. */
  readonly announcedTracks: number | null;
  /** Le service a rendu son maximum (Spotify 100, Apple Music 300) : la playlist en a sans doute davantage, que nous ne pouvons pas lire. */
  readonly sourceCapped: boolean;
}

/** Au-delà de cette part de titres indisponibles, le joueur a de quoi s'étonner : on lui explique. En dessous, on se tait. */
export const UNAVAILABLE_SHARE = 0.1;

/** Combien de titres le « i » montre d'abord, puis combien chaque « + N autres » ajoute. */
export const UNAVAILABLE_FIRST = 10;
export const UNAVAILABLE_MORE = 50;

/** Ce que le « i » liste : tout au-delà de `UNAVAILABLE_SHARE`, sinon les seuls titres que le joueur peut retrouver à la main (rien à faire pour les autres). */
export function tracksToShow({ tracks, announcedTracks }: UnavailableTracks): readonly UnavailableTrack[] {
  if (tracks === null) return [];
  const many = announcedTracks !== null && tracks.length > announcedTracks * UNAVAILABLE_SHARE;
  return many ? tracks : tracks.filter(t => t.canFind);
}
