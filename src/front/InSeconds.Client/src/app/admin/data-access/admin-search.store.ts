import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';
import { EMPTY_INDEX, PlayerHit, SearchIndex, findPlayerByPseudo, searchAdmin } from '../domain/admin-search';
import { AdminSearchApi } from './admin-search.api';

type SearchStatus = 'idle' | 'loading' | 'ready' | 'error';

interface SearchState {
  index: SearchIndex;
  status: SearchStatus;
  query: string;
}

/**
 * La recherche globale de l'admin (fournie par la coque, pour toute la visite) : les joueurs, groupes et morceaux se lisent **à l'ouverture
 * de la recherche** (jamais avant : aucune page ne charge ce qu'elle n'affiche pas) puis à chaque ouverture, pour ne pas chercher dans une
 * liste périmée ; l'ancienne liste reste cherchable pendant la relecture. Le texte tapé reste ici, en mémoire : il n'est ni envoyé, ni journalisé.
 */
export const AdminSearchStore = signalStore(
  withState<SearchState>({ index: EMPTY_INDEX, status: 'idle', query: '' }),
  withComputed(({ index, query }) => ({
    results: computed(() => searchAdmin(index(), query())),
  })),
  withMethods((store, api = inject(AdminSearchApi)) => {
    let latest = 0;

    async function read(): Promise<void> {
      const mine = ++latest;
      patchState(store, { status: store.status() === 'ready' ? 'ready' : 'loading' });
      try {
        const { index, failed } = await api.load();
        if (mine === latest) patchState(store, { index, status: failed ? 'error' : 'ready' });
      } catch {
        if (mine === latest) patchState(store, { status: 'error' });
      }
    }

    return {
      setQuery(query: string): void {
        patchState(store, { query });
      },
      /** À l'ouverture de la recherche : texte vidé, listes relues. */
      async open(): Promise<void> {
        patchState(store, { query: '' });
        await read();
      },
      /** Le joueur de ce pseudo, les listes lues au besoin (un membre de groupe qui ouvre sa fiche) ; `null` s'il est introuvable. */
      async playerByPseudo(pseudo: string): Promise<PlayerHit | null> {
        if (store.status() === 'idle' || store.status() === 'error') await read();
        return findPlayerByPseudo(store.index().players, pseudo);
      },
    };
  }),
);
