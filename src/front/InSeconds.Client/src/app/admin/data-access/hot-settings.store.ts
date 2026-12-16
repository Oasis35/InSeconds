import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import { inject } from '@angular/core';
import { AppError, toAppError } from '../../core/errors/app-error';
import { HotSetting, HotSettingValue } from '../domain/hot-settings';
import { HotSettingsApi } from './hot-settings.api';

interface HotSettingsState {
  /** `null` tant que la liste n'est pas lue (ou en échec : `loadFailed`). */
  settings: HotSetting[] | null;
  loadFailed: boolean;
  /** La clé en cours d'enregistrement. */
  saving: string | null;
}

/**
 * Les réglages modifiables depuis la page Réglages (fourni par la page). Aucune mutation locale : la liste est relue après chaque
 * enregistrement, et une valeur refusée par l'API n'a rien écrit.
 */
export const HotSettingsStore = signalStore(
  withState<HotSettingsState>({ settings: null, loadFailed: false, saving: null }),
  withMethods((store, api = inject(HotSettingsApi)) => {
    async function load(): Promise<void> {
      try {
        patchState(store, { settings: await api.list(), loadFailed: false });
      } catch {
        // Une liste déjà lue reste affichée : un rechargement raté après un enregistrement ne doit pas dire que rien n'a été lu.
        patchState(store, store.settings() === null ? { loadFailed: true } : {});
      }
    }

    return {
      load,
      /** Enregistre un réglage puis relit la liste ; rend l'erreur à afficher, ou `null`. */
      async save(key: string, value: HotSettingValue): Promise<AppError | null> {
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
