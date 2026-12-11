import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withHooks, withMethods, withState } from '@ngrx/signals';
import { AppError, toAppError } from '../../core/errors/app-error';
import { setError, setFulfilled, setPending, withRequestStatus } from '../../core/store/with-request-status';
import {
  Candidate, CandidateSort, CandidateView, PriorityFilter, SourceFilter, candidatesOf, isAddable, isVotable, sortCandidates, todoCount, voteCount,
} from '../domain/candidates';
import { VideoDetail, VideoOutcome } from '../domain/videos';
import { AdminCounts } from './admin-counts';
import { CatalogueApi } from './catalogue.api';

/** Tant que des candidats attendent leur lecture chez Deezer ou leur ajout, la liste est relue à ce rythme. */
export const CANDIDATES_POLL_MS = 3000;
/**
 * Les fans de l'artiste arrivent un peu **après** la lecture du morceau (le même message les lit, une pause plus loin) : à l'ouverture de la page et à chaque
 * fin de lecture, la liste est relue encore ce nombre de fois tant qu'un candidat lu n'a pas ses fans, puis le sondage s'arrête (un candidat d'avant la
 * colonne n'a pas de fans et ne fait sonder que ce court délai : « Relire les fans » est dans Sources).
 */
export const CANDIDATES_FANS_GRACE_POLLS = 5;
/**
 * Les détails d'une vidéo (panneau) arrivent par une lecture à part : un clip trouvé après l'ouverture de la page a son identifiant (la liste le dit) mais pas
 * encore son détail, et une première lecture qui a échoué n'a rien rendu. Tant que c'est le cas, les vidéos sont relues à chaque relecture de la liste, ce
 * nombre de fois au plus (une vidéo vraiment disparue ne fait pas sonder sans fin).
 */
export const CANDIDATES_VIDEOS_GRACE_POLLS = 5;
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
  /** Les vidéos YouTube lues, par candidat ; une vidéo absente a disparu de YouTube. */
  videoDetails: ReadonlyMap<number, VideoDetail>;
  /** YouTube est branché (clé et interrupteur) : sinon rien de YouTube à l'écran. */
  videosConfigured: boolean;
  /** YouTube n'a pas répondu à la dernière lecture : les valeurs gardées restent affichées. */
  videosUnavailable: boolean;
  /** Des détails de vidéo sont attendus : une lecture est en cours ou une relecture est prévue (le budget n'est pas épuisé). Faux : l'absence d'un détail est une réponse (`videosUnavailable` : YouTube ne répond pas ; sinon la vidéo a disparu). */
  videosPending: boolean;
}

/** Le résultat d'une écriture sur une vidéo : l'issue de YouTube (un refus attendu en fait partie), ou l'erreur d'une vraie panne. */
export type VideoWriteResult<T> = { readonly kind: 'outcome'; readonly outcome: VideoOutcome<T> } | { readonly kind: 'error'; readonly error: AppError };

/**
 * Le sas « À valider » : les candidats, leur lecture chez Deezer (suivie par relectures tant qu'il en reste à lire ou à ajouter), la
 * sélection, et les actions (ajouter la sélection au pool, écarter, remettre). Aucune mutation locale : après chaque action la liste
 * est relue.
 *
 * Ce que reçoit l'écran des vidéos : `videosConfigured` est faux tant qu'aucune lecture n'a réussi, y compris quand la **première** lecture échoue (erreur HTTP ou
 * réseau) : YouTube est alors caché, et on réessaie, même si la liste est au calme (au plus `CANDIDATES_VIDEOS_GRACE_POLLS` fois, le budget ne se remet qu'à `load()`) :
 * si la panne dure, YouTube reste caché jusqu'à la réouverture de l'écran. Quand YouTube est fermé (`configured` faux), aucune relecture de plus. Une réponse 200 `configured` et `unavailable`
 * garde YouTube visible : les pastilles viennent de l'état du candidat, les détails (`videoDetails`) se montrent en chargement ou indisponibles.
 */
export const CandidatesStore = signalStore(
  withRequestStatus(),
  withState<CandidatesState>({
    candidates: [], view: 'todo', priority: null, source: null, sort: 'default', selectedIds: [], lastAdd: null, lastVote: null, busy: false,
    videoDetails: new Map<number, VideoDetail>(), videosConfigured: false, videosUnavailable: false, videosPending: false,
  }),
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
    let latestVideos = 0;
    // Vrai dès que la première lecture des vidéos a fini (réussie ou non) ; avant, seule l'ouverture de la page les lit.
    let videosRead = false;
    let videosFailed = false;
    let videosInflight = false;
    let videoRetriesLeft = 0;

    /** Recopie dans l'état ce que les variables locales savent (lecture en cours, relecture à venir) : l'écran dit « chargement » tant que c'est vrai. */
    function syncVideosPending(): void {
      // Une panne de YouTube qui dure ne reste pas « en cours » : les relectures épuisées, l'écran dit « indisponible » (`videosUnavailable`), pas « chargement ».
      const pending = videosInflight || (videosRead && videoRetriesLeft > 0 && videosMissing());
      if (pending !== store.videosPending()) patchState(store, { videosPending: pending });
    }

    /** Un candidat a une vidéo sans détail (clip arrivé après l'ouverture, ou vidéo disparue), ou la dernière lecture a échoué. */
    function videosMissing(): boolean {
      if (videosFailed) return true;
      // YouTube fermé (pas de clé, interrupteur éteint) : un identifiant sans détail n'est pas à relire.
      if (!store.videosConfigured()) return false;
      const details = store.videoDetails();
      return store.candidates().some(c => c.youtubeVideoId !== null && !details.has(c.id));
    }

    function schedulePoll(): void {
      clearTimeout(timer);
      const waiting = store.pendingCount() + store.addingCount();
      idlePolls = waiting === lastWaiting ? idlePolls + 1 : 0;
      lastWaiting = waiting;
      // Des lectures viennent de finir : leurs fans arrivent dans le même message, encore quelques relectures.
      if (waiting > 0) fansGrace = CANDIDATES_FANS_GRACE_POLLS;
      const fansComing = waiting === 0 && fansGrace > 0 && store.withoutFansCount() > 0;
      if (fansComing) fansGrace--;
      const videosComing = videosRead && videoRetriesLeft > 0 && videosMissing();
      if (destroyed || (waiting === 0 && !fansComing && !videosComing) || idlePolls >= CANDIDATES_MAX_IDLE_POLLS) return;
      timer = setTimeout(() => void load(false), CANDIDATES_POLL_MS);
    }

    async function load(showPending = true): Promise<void> {
      const mine = ++latest;
      if (showPending) patchState(store, setPending());
      try {
        const candidates = await api.listCandidates(store.sort());
        if (mine !== latest) return;
        const known = new Set(candidates.map(c => c.id));
        counts.setCandidates(todoCount(candidates));
        patchState(store, { candidates, selectedIds: store.selectedIds().filter(id => known.has(id)) }, setFulfilled());
        syncVideosPending();
      } catch (error) {
        const appError = await toAppError(error);
        if (mine === latest) patchState(store, setError(appError));
      }
      if (mine === latest) {
        if (videosRead && !videosInflight && videoRetriesLeft > 0 && videosMissing()) {
          videoRetriesLeft--;
          void loadVideos();
          syncVideosPending();
        }
        schedulePoll();
      }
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

    /** Lit les vidéos ; un échec ne vide ni la liste ni les valeurs déjà lues, il se dit par `videosUnavailable`. */
    async function loadVideos(): Promise<void> {
      const mine = ++latestVideos;
      videosInflight = true;
      syncVideosPending();
      try {
        const videos = await api.listVideos();
        if (mine !== latestVideos) return;
        patchState(store, {
          videoDetails: new Map(videos.items.map(item => [item.candidateId, item.video])),
          videosConfigured: videos.configured,
          videosUnavailable: videos.unavailable,
        });
        videosFailed = false;
      } catch {
        // Une lecture qui échoue ne rend rien : `videosConfigured` garde sa valeur (faux à la première lecture, YouTube caché jusqu'à une lecture réussie).
        if (mine === latestVideos) {
          videosFailed = true;
          patchState(store, { videosUnavailable: true });
        }
      } finally {
        if (mine === latestVideos) {
          videosInflight = false;
          videosRead = true;
          syncVideosPending();
          // La liste peut être au calme (rien à lire, fans connus) : sans ce rappel, aucun sondage ne réessaierait une lecture qui vient d'échouer.
          if (videosFailed) schedulePoll();
        }
      }
    }

    /** Une écriture sur une vidéo : la liste (état du clip) et les vidéos sont relues ensemble, rien n'est modifié en local. */
    async function reloadAfterVideoWrite(): Promise<void> {
      await Promise.all([load(false), loadVideos()]);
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
        videoRetriesLeft = CANDIDATES_VIDEOS_GRACE_POLLS;
        // La liste d'abord ; les vidéos ne la retardent pas (elles arrivent après, la page ne les attend pas).
        return load().then(() => { void loadVideos(); });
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

      /** Relit les vidéos seules (YouTube vient d'annoncer qu'il n'est plus branché : le bloc doit disparaître). */
      reloadVideos: () => loadVideos(),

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

