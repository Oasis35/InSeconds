import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withHooks, withMethods, withState } from '@ngrx/signals';
import { AppError, toAppError } from '../../core/errors/app-error';
import { setError, setFulfilled, setPending, withRequestStatus } from '../../core/store/with-request-status';
import {
  ArtistTrack, ArtistTracksState, Candidate, CandidateSort, CandidateView, PriorityFilter, SourceFilter, candidatesOf, isAddable, isVotable, sortCandidates, todoCount, voteCount,
} from '../domain/candidates';
import { VideoDetail, VideoOutcome } from '../domain/videos';
import { AdminCounts } from './admin-counts';
import { CatalogueApi } from './catalogue.api';
import { withCandidateVideos } from './with-candidate-videos';

export { CANDIDATES_VIDEOS_GRACE_POLLS } from './with-candidate-videos';

/** Tant que des candidats attendent leur lecture chez Deezer ou leur ajout, la liste est relue à ce rythme. */
/** Ce qui, en changeant, change les morceaux à comparer. */
const candidatesSignature = (list: readonly Candidate[]) => list.map(c => `${c.id}${c.isDismissed ? 'x' : ''}`).sort((a, b) => a.localeCompare(b)).join();

export const CANDIDATES_POLL_MS = 3000;
/**
 * Les fans de l'artiste arrivent un peu **après** la lecture du morceau (le même message les lit, une pause plus loin) : à l'ouverture de la page et à chaque
 * fin de lecture, la liste est relue encore ce nombre de fois tant qu'un candidat lu n'a pas ses fans, puis le sondage s'arrête (un candidat d'avant la
 * colonne n'a pas de fans et ne fait sonder que ce court délai : « Relire les fans » est dans Sources).
 */
export const CANDIDATES_FANS_GRACE_POLLS = 5;
/** Sans progrès (rien de lu ni d'ajouté) pendant ce nombre de relectures de suite, le sondage s'arrête : Deezer ne répond pas, « Relancer la lecture » reprend. */
export const CANDIDATES_MAX_IDLE_POLLS = 20;

interface CandidatesState {
  candidates: readonly Candidate[];
  view: CandidateView;
  priority: PriorityFilter;
  source: SourceFilter;
  /** Le tri de la liste, fait par le serveur ; `default` : l'ordre de l'écran (priorité, puis rang). */
  sort: CandidateSort;
  selectedIds: readonly number[];
  /** Ce que la dernière demande d'ajout a donné (message sous la liste) ; `null` : rien à dire. */
  lastAdd: { queued: number; skipped: number } | null;
  /** Ce que la dernière soumission au vote a donné (message sous la liste, « plafond atteint » compris) ; `null` : rien à dire. */
  lastVote: { changed: number; skipped: number; open: boolean } | null;
  /** Une action en cours d'envoi : les boutons attendent. */
  busy: boolean;
  /** Les morceaux à comparer, par candidat, une fois demandés. */
  artistTracks: ReadonlyMap<number, ArtistTracksState>;
}

/** Le résultat d'une écriture sur une vidéo : l'issue de YouTube (un refus attendu en fait partie), ou l'erreur d'une vraie panne. */
export type VideoWriteResult<T> = { readonly kind: 'outcome'; readonly outcome: VideoOutcome<T> } | { readonly kind: 'error'; readonly error: AppError };

/**
 * Le sas « À valider » : les candidats, leur lecture chez Deezer (suivie par relectures tant qu'il en reste à lire ou à ajouter), la
 * sélection, et les actions (ajouter la sélection au pool, écarter, remettre). Aucune mutation locale : après chaque action la liste
 * est relue.
 *
 * Les vidéos YouTube sont lues par `withCandidateVideos` (leur propre lecture, leurs états et leur budget de relectures) ; ce store ne fait que la fusionner au sondage de la liste.
 */
export const CandidatesStore = signalStore(
  withRequestStatus(),
  withState<CandidatesState>({
    candidates: [], view: 'todo', priority: null, source: null, sort: 'default', selectedIds: [], lastAdd: null, lastVote: null, busy: false, artistTracks: new Map(),
  }),
  withCandidateVideos(),
  withComputed(({ candidates, view, priority, source, sort, selectedIds }) => {
    // Le tri par défaut est celui de l'écran ; un autre tri vient du serveur, la liste le garde tel quel (le filtre ne change pas l'ordre).
    const shown = computed(() => {
      const list = candidatesOf(candidates(), view(), priority(), source());
      return sort() === 'default' ? sortCandidates(list) : list;
    });
    return {
      shown,
      /** Les filtres posés (priorité, origine, tri autre que le défaut) : le chiffre du bouton « Filtres ». */
      activeFilterCount: computed(() => (priority() === null ? 0 : 1) + (source() === null ? 0 : 1) + (sort() === 'default' ? 0 : 1)),
      /** Ceux qui restent à traiter (ni écartés, ni ajoutés) : le chiffre de l'onglet. */
      todoCount: computed(() => todoCount(candidates())),
      dismissedCount: computed(() => candidates().filter(c => c.isDismissed).length),
      /** Pas encore lus chez Deezer : leur lecture est en cours. */
      pendingCount: computed(() => candidates().filter(c => c.status === 'pending' && !c.isDismissed).length),
      /** Ceux qui sont au vote : le chiffre de la pastille « Au vote ». */
      voteCount: computed(() => voteCount(candidates())),
      addingCount: computed(() => candidates().filter(c => c.isAdding).length),
      /** Lus, pas écartés, et les fans de l'artiste ne sont pas encore connus. */
      withoutFansCount: computed(() => candidates().filter(c => c.status === 'ready' && !c.isDismissed && c.artistFans === null).length),
      /** Ce que la sélection permet d'ajouter au pool. */
      addableSelectedIds: computed(() => {
        const selected = new Set(selectedIds());
        return candidates().filter(c => selected.has(c.id) && isAddable(c)).map(c => c.id);
      }),
      /** Ce que la sélection permet de soumettre au vote. */
      votableSelectedIds: computed(() => {
        const selected = new Set(selectedIds());
        return candidates().filter(c => selected.has(c.id) && isVotable(c)).map(c => c.id);
      }),
      /** Ce que la sélection permet de retirer du vote. */
      withdrawableSelectedIds: computed(() => {
        const selected = new Set(selectedIds());
        return candidates().filter(c => selected.has(c.id) && c.inVote).map(c => c.id);
      }),
      /** Les cases de la vue qu'on peut cocher pour ajouter (lues, avec extrait, pas au pool). */
      addableShownIds: computed(() => shown().filter(c => isAddable(c) || c.inVote).map(c => c.id)),
    };
  }),
  withMethods((store, api = inject(CatalogueApi), counts = inject(AdminCounts)) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let latest = 0;
    let destroyed = false;
    let idlePolls = 0;
    let lastWaiting = -1;
    let fansGrace = 0;
    // Des lectures de la liste en cours : une lecture de vidéos qui échoue pendant l'une d'elles laisse la liste reprogrammer le sondage (une seule fois).
    let listInflight = 0;

    function schedulePoll(): void {
      clearTimeout(timer);
      const waiting = store.pendingCount() + store.addingCount();
      idlePolls = waiting === lastWaiting ? idlePolls + 1 : 0;
      lastWaiting = waiting;
      // Des lectures viennent de finir : leurs fans arrivent dans le même message, encore quelques relectures.
      if (waiting > 0) fansGrace = CANDIDATES_FANS_GRACE_POLLS;
      const fansComing = waiting === 0 && fansGrace > 0 && store.withoutFansCount() > 0;
      if (fansComing) fansGrace--;
      if (destroyed || (waiting === 0 && !fansComing && !store.videosComing()) || idlePolls >= CANDIDATES_MAX_IDLE_POLLS) return;
      timer = setTimeout(() => void load(false), CANDIDATES_POLL_MS);
    }

    /** Lit les vidéos ; si la lecture échoue alors que la liste est au calme, le sondage est reprogrammé (sinon aucune relecture ne partirait). */
    async function readVideos(): Promise<void> {
      const failed = await store.readVideos();
      if (failed && listInflight === 0) schedulePoll();
    }

    async function load(showPending = true): Promise<void> {
      const mine = ++latest;
      listInflight++;
      if (showPending) patchState(store, setPending());
      try {
        const candidates = await api.listCandidates(store.sort());
        if (mine !== latest) return;
        const known = new Set(candidates.map(c => c.id));
        const changed = candidatesSignature(candidates) !== candidatesSignature(store.candidates());
        counts.setCandidates(todoCount(candidates));
        patchState(store, { candidates, selectedIds: store.selectedIds().filter(id => known.has(id)) }, setFulfilled());
        store.syncVideosPending();
        // Un candidat parti, ajouté ou écarté : le pool et le sas ont changé (l'ajout se fait en arrière-plan, d'où la relecture au sondage).
        if (changed) void refreshArtistTracks();
      } catch (error) {
        const appError = await toAppError(error);
        if (mine === latest) patchState(store, setError(appError));
      } finally {
        // Même une lecture dépassée par une plus récente (retour anticipé ci-dessus) rend son tour : sinon le compteur resterait au-dessus de zéro toute la vie de la page.
        listInflight--;
      }
      if (mine === latest) {
        if (store.startDueRetry()) void readVideos();
        schedulePoll();
      }
    }

    function setArtistTracks(id: number, state: ArtistTracksState): void {
      patchState(store, { artistTracks: new Map(store.artistTracks()).set(id, state) });
    }

    /** Lit les morceaux à comparer ; la liste déjà montrée reste en place pendant la relecture. */
    async function loadArtistTracks(id: number): Promise<void> {
      const known = store.artistTracks().get(id)?.tracks ?? [];
      setArtistTracks(id, { status: known.length > 0 ? 'ready' : 'loading', tracks: known });
      try {
        setArtistTracks(id, { status: 'ready', tracks: await api.candidateArtistTracks(id) });
      } catch {
        setArtistTracks(id, { status: 'error', tracks: [] });
      }
    }

    /** Après une action, le pool et le sas ont changé : les listes déjà lues le sont de nouveau, celles des candidats partis sont oubliées. */
    async function refreshArtistTracks(): Promise<void> {
      const present = new Set(store.candidates().map(c => c.id));
      const kept = new Map([...store.artistTracks()].filter(([id]) => present.has(id)));
      patchState(store, { artistTracks: kept });
      await Promise.all([...kept.keys()].map(loadArtistTracks));
    }

    /** Lance une action, relit la liste dans tous les cas (une partie a pu aboutir) et rend l'erreur, ou `null`. */
    async function act(action: () => Promise<void>): Promise<AppError | null> {
      idlePolls = 0;
      patchState(store, { busy: true });
      let error: AppError | null = null;
      try {
        await action();
      } catch (error_) {
        error = await toAppError(error_);
      }
      patchState(store, { busy: false });
      await load(false);
      return error;
    }

    /** Une écriture sur une vidéo : la liste (état du clip) et les vidéos sont relues ensemble, rien n'est modifié en local. */
    async function reloadAfterVideoWrite(): Promise<void> {
      await Promise.all([load(false), readVideos()]);
    }

    /** Ce qu'une action décoche : toute la sélection (action groupée) ou seulement les cases traitées (action d'une ligne). */
    function unselect(ids: readonly number[], all: boolean): void {
      patchState(store, { selectedIds: all ? [] : store.selectedIds().filter(id => !ids.includes(id)) });
    }

    function addIds(ids: readonly number[], all: boolean): Promise<AppError | null> {
      patchState(store, { lastAdd: null });
      return act(async () => {
        patchState(store, { lastAdd: await api.addCandidates(ids) });
        unselect(ids, all);
      });
    }

    function voteIds(ids: readonly number[], open: boolean, all: boolean): Promise<AppError | null> {
      patchState(store, { lastVote: null });
      return act(async () => {
        const result = await api.submitCandidatesToVote(ids, open);
        patchState(store, { lastVote: { ...result, open } });
        unselect(ids, all);
      });
    }

    function dismissIds(ids: readonly number[], dismissed: boolean, all: boolean): Promise<AppError | null> {
      if (dismissed) patchState(store, { lastAdd: null });
      return act(async () => {
        await api.dismissCandidates(ids, dismissed);
        unselect(ids, all);
      });
    }

    return {
      load: () => {
        idlePolls = 0;
        // À l'ouverture, des fans peuvent être en route (la lecture finit pendant qu'on arrive) : le délai de grâce court aussi.
        fansGrace = CANDIDATES_FANS_GRACE_POLLS;
        store.resetVideoRetries();
        // La liste d'abord ; les vidéos ne la retardent pas (elles arrivent après, la page ne les attend pas).
        return load().then(() => { void readVideos(); });
      },

      setView(view: CandidateView): void {
        patchState(store, { view, selectedIds: [], lastVote: null });
      },
      setPriority(priority: PriorityFilter): void {
        patchState(store, { priority });
      },
      setSource(source: SourceFilter): void {
        patchState(store, { source });
      },
      /** Change le tri : le serveur trie, la liste est relue (la sélection est gardée). */
      setSort(sort: CandidateSort): Promise<void> {
        patchState(store, { sort });
        return load(false);
      },

      toggleSelection(id: number): void {
        const selected = store.selectedIds();
        patchState(store, { selectedIds: selected.includes(id) ? selected.filter(x => x !== id) : [...selected, id] });
      },
      /** Coche tout ce qu'on peut ajouter dans la vue ; si tout l'est déjà, décoche. */
      toggleAllShown(): void {
        const ids = store.addableShownIds();
        const all = ids.length > 0 && ids.every(id => store.selectedIds().includes(id));
        patchState(store, { selectedIds: all ? [] : ids });
      },
      clearSelection: () => patchState(store, { selectedIds: [] }),

      /** Ajoute au pool les candidats cochés (ceux qu'on peut ajouter) ; l'ajout se fait en arrière-plan, par lots espacés. */
      addSelected: () => addIds(store.addableSelectedIds(), true),
      /** Écarte les candidats cochés. */
      dismissSelected: () => dismissIds(store.selectedIds(), true, true),
      /** Remet les candidats cochés (vue « Écartés ») dans la liste à traiter. */
      restoreSelected: () => dismissIds(store.selectedIds(), false, true),
      /** Soumet au vote les candidats cochés qui le peuvent ; ils restent dans le sas. */
      voteSelected: () => voteIds(store.votableSelectedIds(), true, true),
      /** Retire du vote les candidats cochés qui y sont (leurs voix sont gardées). */
      withdrawSelected: () => voteIds(store.withdrawableSelectedIds(), false, true),
      /** Les mêmes actions pour un seul candidat, sur place dans sa ligne (la sélection garde les autres cases). */
      addOne: (id: number) => addIds([id], false),
      dismissOne: (id: number) => dismissIds([id], true, false),
      restoreOne: (id: number) => dismissIds([id], false, false),
      voteOne: (id: number) => voteIds([id], true, false),
      withdrawOne: (id: number) => voteIds([id], false, false),

      loadArtistTracks,
      /** L'adresse d'un extrait d'un morceau de la liste de l'artiste ; `null` : Deezer n'en rend pas. */
      artistPreviewUrl: (track: ArtistTrack) => (track.inSas ? api.candidatePreviewUrl(track.id) : api.findPreviewUrl(track)),

      /** Relit les vidéos seules (YouTube vient d'annoncer qu'il n'est plus branché : le bloc doit disparaître). */
      reloadVideos: () => readVideos(),

      /** Relance la lecture des candidats que Deezer n'a pas encore rendus. */
      reread: () => act(async () => { await api.rereadCandidates(); }),

      /** Lit un lien collé pour l'aperçu, sans rien enregistrer ; rend l'issue (un refus attendu en fait partie) ou l'erreur, jamais ne lève. */
      async previewVideo(value: string): Promise<VideoWriteResult<VideoDetail>> {
        try {
          return { kind: 'outcome', outcome: await api.previewVideo(value) };
        } catch (error) {
          return { kind: 'error', error: await toAppError(error) };
        }
      },

      /** Retient la vidéo du lien collé pour un candidat, puis relit la liste et les vidéos ; rend le résultat (issue ou erreur), jamais ne lève. */
      async setVideo(candidateId: number, value: string): Promise<VideoWriteResult<VideoDetail>> {
        let result: VideoWriteResult<VideoDetail>;
        try {
          result = { kind: 'outcome', outcome: await api.setVideo(candidateId, value) };
        } catch (error) {
          result = { kind: 'error', error: await toAppError(error) };
        }
        await reloadAfterVideoWrite();
        return result;
      },

      /** Retire la vidéo d'un candidat (le clip passe à « effacé »), puis relit ; rend l'erreur, ou `null`. */
      async removeVideo(candidateId: number): Promise<AppError | null> {
        let error: AppError | null = null;
        try {
          await api.removeVideo(candidateId);
        } catch (error_) {
          error = await toAppError(error_);
        }
        await reloadAfterVideoWrite();
        return error;
      },

      /** Une adresse d'extrait neuve (elle expire au bout de 15 min). */
      previewUrl: (id: number) => api.candidatePreviewUrl(id),

      clearTimers(): void {
        destroyed = true;
        clearTimeout(timer);
      },
    };
  }),
  withHooks({ onDestroy: store => store.clearTimers() }),
);

