import { InjectionToken, Signal, Type } from '@angular/core';

/**
 * Ce que les domaines posent dans la cloche de l'accueil. `core` ne connaît aucun domaine : chaque partie est un service de la racine, chargé à la demande et
 * seulement pour un compte qui a le droit `permission` (`null` : pour tout joueur connu, invité compris).
 */
export interface BellPart<T> {
  readonly permission: string | null;
  readonly load: () => Promise<Type<T>>;
}

/** Des nouvelles, en haut de la bulle (les défis de groupe, la semaine des groupes) : un domaine par partie. */
export interface BellNews {
  /** Combien ne sont pas lues : la pastille de la cloche, qui s'agite tant qu'il en reste. */
  readonly unread: Signal<number>;
  /** La liste, posée dans la bulle. */
  readonly list: Type<unknown>;
  /** Combien de lignes elle a à montrer. */
  readonly count: Signal<number>;
  /** Elle sait dire « rien de neuf » : la cloche existe alors même sans ligne, et cette liste s'affiche quand aucune partie n'a rien. */
  readonly showsEmpty: boolean;
  /** Relit les nouvelles à l'arrivée sur l'accueil ; absent pour une partie qui se rafraîchit seule. */
  readonly refresh?: () => void;
}

/** Les notifications du téléphone, au pied de la bulle. */
export interface BellSettings {
  /** Ce navigateur peut les recevoir (ou le pourra, une fois l'appli installée). */
  readonly available: Signal<boolean>;
  /** Relit l'état de cet appareil : à chaque arrivée sur l'accueil, une lecture manquée se rattrape. */
  readonly refresh: () => void;
  /** Le point ambre : elles ne sont pas activées et le joueur n'a pas encore ouvert la cloche pour le voir. */
  readonly invites: (gamesPlayed: number) => boolean;
  /** La bulle vient de s'ouvrir. */
  readonly opened: () => void;
  /** La ligne et son interrupteur. */
  readonly row: Type<unknown>;
}

/** Les parties de nouvelles, dans l'ordre où la bulle les empile (`multi`). */
export const BELL_NEWS = new InjectionToken<readonly BellPart<BellNews>[]>('BELL_NEWS', { factory: () => [] });
export const BELL_SETTINGS = new InjectionToken<BellPart<BellSettings> | null>('BELL_SETTINGS', { factory: () => null });
