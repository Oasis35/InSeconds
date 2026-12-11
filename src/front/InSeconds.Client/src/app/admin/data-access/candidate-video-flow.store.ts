import { effect, inject, untracked } from '@angular/core';
import { patchState, signalStore, withHooks, withMethods, withState } from '@ngrx/signals';
import { errorMessageKey } from '../../core/errors/error-messages';
import { VIDEO_REFUSAL_CODES, VideoFlow, isTransientRefusal } from '../domain/videos';
import { CandidatesStore } from './candidates.store';

interface FlowsState {
  /** L'étape en cours de « Changer la vidéo » de chaque candidat (aperçu, erreur, appel en attente) : une ligne ne gêne jamais une autre. */
  flows: ReadonlyMap<number, VideoFlow>;
}

/**
 * Le parcours « Changer la vidéo » de chaque candidat du sas : l'aperçu du lien collé, l'erreur à dire, l'appel qui attend sa fin. Fourni par la page, à côté de
 * `CandidatesStore` qui fait les appels (et relit la liste et les vidéos après une écriture).
 *
 * Une étape n'a de sens que tant que la ligne qui l'a lancée est là : un appel qui finit après que l'étape a changé (la ligne s'est repliée, un autre appel a commencé)
 * n'écrit plus rien (`isCurrent`, par identité de l'objet). Un candidat qui quitte la liste perd son étape. YouTube qui n'est plus branché (`notConfigured`) ferme l'étape
 * et fait relire les vidéos : le bloc disparaît quand `configured` tombe. À l'enregistrement, un refus passager (indisponible, quota) et une erreur d'API (coupure, 500 : rien
 * ne dit que le lien est mauvais) gardent l'aperçu et « C'est le bon » pour réessayer ; un verdict stable (lien invalide, vidéo introuvable) efface l'aperçu.
 */
export const CandidateVideoFlowStore = signalStore(
  withState<FlowsState>({ flows: new Map<number, VideoFlow>() }),
  withMethods((store, candidates = inject(CandidatesStore)) => {
    /** Pose (ou, avec `null`, oublie) l'étape d'un candidat sans toucher à celles des autres. */
    function setFlow(candidateId: number, flow: VideoFlow | null): void {
      const next = new Map(store.flows());
      if (flow === null) next.delete(candidateId);
      else next.set(candidateId, flow);
      patchState(store, { flows: next });
    }

    /** L'étape posée par l'appel est toujours celle du candidat. */
    function isCurrent(candidateId: number, started: VideoFlow): boolean {
      return store.flows().get(candidateId) === started;
    }

    function failed(candidateId: number, errorKey: string, preview: VideoFlow['preview'] = null): void {
      setFlow(candidateId, { candidateId, preview, errorKey, working: null });
    }

    /** YouTube n'est plus branché (clé retirée, interrupteur fermé) : l'étape se ferme et les vidéos sont relues. */
    function dropAndRereadVideos(candidateId: number): void {
      setFlow(candidateId, null);
      void candidates.reloadVideos();
    }

    return {
      /** Oublie l'étape d'un candidat (le champ s'ouvre ou se referme, la ligne se replie). */
      reset: (candidateId: number): void => setFlow(candidateId, null),

      /** Ne garde que les étapes de ces candidats : ceux qui ont quitté la liste n'ont plus de ligne où les montrer. */
      keepOnly(candidateIds: ReadonlySet<number>): void {
        const stale = [...store.flows().keys()].filter(id => !candidateIds.has(id));
        if (stale.length === 0) return;
        const next = new Map(store.flows());
        for (const id of stale) next.delete(id);
        patchState(store, { flows: next });
      },

      /** Lit le lien collé sans rien enregistrer : l'aperçu ou une phrase d'erreur revient dans le bloc YouTube. */
      async preview(candidateId: number, value: string): Promise<void> {
        const started: VideoFlow = { candidateId, preview: null, errorKey: null, working: 'preview' };
        setFlow(candidateId, started);
        const result = await candidates.previewVideo(value);
        if (!isCurrent(candidateId, started)) return;
        if (result.kind === 'error') failed(candidateId, errorMessageKey(result.error.code));
        else if (!result.outcome.ok && result.outcome.refusal === 'notConfigured') dropAndRereadVideos(candidateId);
        else if (!result.outcome.ok) failed(candidateId, errorMessageKey(VIDEO_REFUSAL_CODES[result.outcome.refusal]));
        else setFlow(candidateId, { candidateId, preview: result.outcome.value, errorKey: null, working: null });
      },

      /** Retient la vidéo du lien collé ; le store relit ensuite la liste et les vidéos. Réussi, l'étape est oubliée (le bloc referme son champ). */
      async save(candidateId: number, value: string): Promise<void> {
        const preview = store.flows().get(candidateId)?.preview ?? null;
        const started: VideoFlow = { candidateId, preview, errorKey: null, working: 'save' };
        setFlow(candidateId, started);
        const result = await candidates.setVideo(candidateId, value);
        if (!isCurrent(candidateId, started)) return;
        if (result.kind === 'outcome' && result.outcome.ok) {
          setFlow(candidateId, null);
        } else if (result.kind === 'error') {
          failed(candidateId, errorMessageKey(result.error.code), preview);
        } else if (!result.outcome.ok && result.outcome.refusal === 'notConfigured') {
          dropAndRereadVideos(candidateId);
        } else if (!result.outcome.ok) {
          const refusal = result.outcome.refusal;
          failed(candidateId, errorMessageKey(VIDEO_REFUSAL_CODES[refusal]), isTransientRefusal(refusal) ? preview : null);
        }
      },

      /** Retire la vidéo du candidat ; le store relit ensuite. Une erreur se dit dans le bloc. */
      async remove(candidateId: number): Promise<void> {
        const started: VideoFlow = { candidateId, preview: null, errorKey: null, working: 'remove' };
        setFlow(candidateId, started);
        const error = await candidates.removeVideo(candidateId);
        if (!isCurrent(candidateId, started)) return;
        if (error === null) setFlow(candidateId, null);
        else failed(candidateId, errorMessageKey(error.code));
      },
    };
  }),
  withHooks({
    onInit(store) {
      const candidates = inject(CandidatesStore);
      // Un candidat qui quitte la liste (ajouté, écarté pour de bon) perd son étape : sans cela elle resterait en mémoire pour une ligne qui n'existe plus.
      effect(() => {
        const ids = new Set(candidates.candidates().map(c => c.id));
        untracked(() => store.keepOnly(ids));
      });
    },
  }),
);
