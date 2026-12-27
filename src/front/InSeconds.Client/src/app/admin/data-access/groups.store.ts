import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';
import { AppError, toAppError } from '../../core/errors/app-error';
import { setError, setFulfilled, setPending, withRequestStatus } from '../../core/store/with-request-status';
import { AdminGroup, AdminGroupMember, filterGroups } from '../domain/admin-group';
import { AdminGroupsApi } from './groups.api';

type MembersStatus = 'idle' | 'loading' | 'error';

interface GroupsState {
  groups: readonly AdminGroup[];
  filter: string;
  /** Les groupes dont une action attend la réponse de l'API (une seule action à la fois par groupe). */
  pendingIds: readonly number[];
  /** La dernière action refusée par l'API (l'état affiché n'a pas changé) : le code à traduire, avec le groupe visé. */
  actionError: { groupId: number; error: AppError } | null;
  /** Le groupe dont la page est ouverte (un seul à la fois) : ses membres et la modération s'y affichent. */
  selectedId: number | null;
  /** Les membres déjà lus, par groupe : ils restent affichés pendant une relecture. */
  members: Readonly<Record<number, readonly AdminGroupMember[]>>;
  membersStatus: MembersStatus;
}

/**
 * La liste des groupes de l'admin et la page de l'un d'eux : tous les groupes (lus à l'ouverture), filtre texte, le groupe ouvert avec ses membres (lus à chaque ouverture),
 * et la modération : renommer, remettre le nom à zéro, supprimer. Aucune mutation locale : après chaque action acceptée par l'API, la liste et
 * les membres sont relus ; un refus se lit dans `actionError` (rien n'a changé à l'écran).
 */
export const AdminGroupsStore = signalStore(
  withRequestStatus(),
  withState<GroupsState>({ groups: [], filter: '', pendingIds: [], actionError: null, selectedId: null, members: {}, membersStatus: 'idle' }),
  withComputed(({ groups, filter, selectedId, members, membersStatus }) => ({
    filteredGroups: computed(() => filterGroups(groups(), filter())),
    /** Les membres du groupe ouvert (`null` tant qu'aucune lecture n'a abouti) et l'état de leur lecture. */
    selectedMembers: computed(() => {
      const id = selectedId();
      return id === null ? null : { members: members()[id] ?? null, status: membersStatus() };
    }),
  })),
  withMethods((store, api = inject(AdminGroupsApi)) => {
    let latestLoad = 0;
    let latestMembers = 0;

    /**
     * Joue une action sur un groupe : pose son attente, rend si elle a réussi, garde l'erreur sinon. Une fois l'API d'accord, la liste et les membres
     * sont relus ; si cette relecture échoue, l'action reste réussie (`true`) et l'échec de lecture s'affiche comme celui d'un chargement.
     */
    async function act(groupId: number, action: () => Promise<void>): Promise<boolean> {
      if (store.pendingIds().includes(groupId)) return false;
      patchState(store, { pendingIds: [...store.pendingIds(), groupId], actionError: null });
      try {
        await action();
        await refreshAfterAction();
        return true;
      } catch (error) {
        patchState(store, { actionError: { groupId, error: await toAppError(error) } });
        return false;
      } finally {
        patchState(store, { pendingIds: store.pendingIds().filter(id => id !== groupId) });
      }
    }

    /**
     * Relit les groupes (noms, effectifs, créateurs) et les membres du groupe ouvert, sans repasser par l'état de chargement : la liste reste à
     * l'écran. Si le groupe ouvert a disparu, sa page se vide (et revient à la liste).
     */
    async function refresh(): Promise<void> {
      const mine = ++latestLoad;
      const groups = await api.list();
      // Une lecture plus récente (un retour à la liste) l'emporte ; sinon celle-ci a pu en dépasser une en cours, qu'elle termine.
      if (mine === latestLoad) patchState(store, { groups }, setFulfilled());
      const selected = store.selectedId();
      if (selected === null) return;
      if (!groups.some(g => g.id === selected)) {
        latestMembers++;
        patchState(store, { selectedId: null, membersStatus: 'idle' });
        return;
      }
      const mineMembers = ++latestMembers;
      const members = await api.members(selected);
      if (mineMembers === latestMembers) patchState(store, { members: { ...store.members(), [selected]: members }, membersStatus: 'idle' });
    }

    async function refreshAfterAction(): Promise<void> {
      try {
        await refresh();
      } catch (error) {
        patchState(store, { membersStatus: store.selectedId() === null ? 'idle' : 'error' }, setError(await toAppError(error)));
      }
    }

    async function read(): Promise<void> {
      const mine = ++latestLoad;
      try {
        const groups = await api.list();
        if (mine === latestLoad) patchState(store, { groups }, setFulfilled());
      } catch (error) {
        const appError = await toAppError(error);
        if (mine === latestLoad) patchState(store, setError(appError));
      }
    }

    async function load(): Promise<void> {
      patchState(store, { actionError: null }, setPending());
      await read();
    }

    return {
      load,

      /** À l'ouverture de la liste ou de la page d'un groupe : la première lecture passe par l'état de chargement, les suivantes gardent la liste à l'écran. */
      open: (): Promise<void> => (store.isFulfilled() ? read() : load()),

      setFilter: (filter: string) => patchState(store, { filter }),

      /** Donne un autre nom au groupe, puis relit ; rend `true` si l'API l'a accepté (400 `social.invalid_name` sinon). */
      renameGroup: (groupId: number, name: string): Promise<boolean> =>
        act(groupId, () => api.rename(groupId, name).then(() => undefined)),

      /** Remplace le nom par le nom de remplacement que choisit l'API, puis relit. */
      resetGroupName: (groupId: number): Promise<boolean> =>
        act(groupId, () => api.resetName(groupId).then(() => undefined)),

      /** Supprime le groupe, puis relit : il disparaît de la liste et sa page se vide. */
      removeGroup: (groupId: number): Promise<boolean> =>
        act(groupId, async () => {
          await api.remove(groupId);
        }),

      /** Ouvre la page d'un groupe (et relit ses membres), ou la quitte avec `null`. */
      async show(groupId: number | null): Promise<void> {
        if (groupId === store.selectedId()) return;
        const mine = ++latestMembers;
        patchState(store, { actionError: null });
        if (groupId === null) {
          patchState(store, { selectedId: null, membersStatus: 'idle' });
          return;
        }
        patchState(store, { selectedId: groupId, membersStatus: 'loading' });
        try {
          const members = await api.members(groupId);
          if (mine !== latestMembers) return;
          patchState(store, { members: { ...store.members(), [groupId]: members }, membersStatus: 'idle' });
        } catch {
          if (mine === latestMembers) patchState(store, { membersStatus: 'error' });
        }
      },

      /** Confie le groupe au membre de ce pseudo, puis relit les membres : l'ancien créateur n'est plus qu'un membre. */
      transferOwner: (groupId: number, pseudo: string): Promise<boolean> =>
        act(groupId, async () => {
          await api.transferOwner(groupId, pseudo);
        }),

      /**
       * Retire le membre, avec le successeur désigné quand c'est le créateur, puis relit la liste et les membres. Le dernier membre retiré supprime le
       * groupe : il disparaît de la liste et sa page se vide.
       */
      removeMember: (groupId: number, pseudo: string, successor: string | null): Promise<boolean> =>
        act(groupId, async () => {
          await api.removeMember(groupId, pseudo, successor);
        }),

      clearActionError: () => patchState(store, { actionError: null }),
    };
  }),
);
