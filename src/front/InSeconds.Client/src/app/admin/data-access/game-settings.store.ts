import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import { inject } from '@angular/core';
import { AppError, toAppError } from '../../core/errors/app-error';
import { GameSetting } from '../domain/game-settings';
import { GameSettingsApi } from './game-settings.api';

interface GameSettingsState {
  /** `null` tant que la liste n'est pas lue (ou en échec : `loadFailed`). */
  settings: GameSetting[] | null;
  loadFailed: boolean;
  /** La clé en cours d'enregistrement. */
  saving: string | null;
}

/**
 * Les réglages du jeu modifiables depuis la page Système (fourni par la page). Aucune mutation locale : la liste est relue après chaque
 * enregistrement, et une valeur refusée par l'API n'a rien écrit.
 */
export const GameSettingsStore = signalStore(
  withState<GameSettingsState>({ settings: null, loadFailed: false, saving: null }),
  withMethods((store, api = inject(GameSettingsApi)) => {
    async function load(): Promise<void> {
      try {
        patchState(store, { settings: await api.list(), loadFailed: false });
      } catch {
        patchState(store, { settings: null, loadFailed: true });
      }
    }

    return {
      load,
      /** Enregistre un réglage puis relit la liste ; rend l'erreur à afficher, ou `null`. */
      async save(key: string, value: number): Promise<AppError | null> {
        patchState(store, { saving: key });
        try {
          await api.update(key, value);
        } catch (error) {
          patchState(store, { saving: null });
          return toAppError(error);
        }
        await load();
        patchState(store, { saving: null });
        return null;
      },
    };
  }),
);
