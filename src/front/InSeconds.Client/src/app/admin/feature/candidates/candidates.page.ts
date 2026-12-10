import { ChangeDetectionStrategy, Component, DestroyRef, Injector, computed, effect, inject, signal, untracked } from '@angular/core';
import { DialogRef } from '@angular/cdk/dialog';
import { TranslatePipe } from '@ngx-translate/core';
import { AudioPreviewPlayer } from '../../../core/audio-preview/audio-preview.player';
import { AppError } from '../../../core/errors/app-error';
import { errorMessageKey } from '../../../core/errors/error-messages';
import { AdminLoadErrorComponent } from '../../ui/load-state/admin-load-error.component';
import { AdminActionBar } from '../../data-access/admin-action-bar';
import { CandidatesStore } from '../../data-access/candidates.store';
import { VideoFlow, VideoRefusal } from '../../domain/videos';
import { Candidate, CANDIDATE_PRIORITIES, CANDIDATE_SORTS, CANDIDATE_SOURCES, CandidateSource, PriorityFilter } from '../../domain/candidates';
import { CandidateListComponent } from '../../ui/candidates/candidate-list/candidate-list.component';
import { AdminEmptyStateComponent } from '../../ui/load-state/admin-empty-state.component';
import { ModalService } from '../../../ui/modal/modal.service';
import { CandidateVideoDialogComponent, CandidateVideoDialogData } from './candidate-video-dialog/candidate-video-dialog.component';

/**
 * `/admin/a-valider` (onglet « Contenu », page « À valider ») : le sas des morceaux candidats. Les candidats sont lus chez Deezer en
 * arrière-plan et par lots espacés (la liste se rafraîchit seule) ; l'admin écoute chaque extrait (▶ à côté), puis ajoute ou écarte **depuis la ligne** (« Ajouter », « Écarter » toujours là), ou coche
 * ce qu'il garde et clique « Ajouter la sélection » : rien n'entre dans le pool sans un clic. Ce qu'il ne veut pas est écarté, et peut être remis. Plus aucun écran
 * n'y dépose de morceaux : le sas se remplit par la tâche de suggestion (`catalogue-suggest-new`). Les filtres (origine, priorité) sont repliés derrière un bouton.
 */
@Component({
  selector: 'app-candidates-page',
  imports: [AdminEmptyStateComponent, TranslatePipe, AdminLoadErrorComponent, CandidateListComponent],
  providers: [CandidatesStore, AudioPreviewPlayer],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block w-full min-w-0' },
  template: `
    <div class="flex flex-col gap-4 w-full max-w-2xl lg:max-w-none">
      <p class="text-sm" style="color:var(--text-muted)">{{ 'admin.candidates.help' | translate }}</p>

      @if (store.error(); as error) {
        <app-admin-load-error [messageKey]="errorMessageKey(error.code)" [traceId]="error.traceId" (retry)="store.load()" />
      }

      <div class="flex flex-wrap items-center gap-2" role="group">
        <button type="button" class="text-sm px-3 min-h-11 rounded-full" data-testid="candidates-filters-toggle" [attr.aria-expanded]="filtersOpen()"
          aria-controls="candidates-filters" [style.color]="store.activeFilterCount() > 0 ? 'var(--text-hi)' : 'var(--text-muted)'"
          style="border:1px solid var(--border-neutral)" (click)="filtersOpen.set(!filtersOpen())">
          {{ 'admin.candidates.filters' | translate: { count: store.activeFilterCount() } }} {{ filtersOpen() ? '▴' : '▾' }}
        </button>
        <button type="button" class="text-sm px-3 min-h-11 rounded-full" data-testid="candidates-view-todo" [attr.aria-pressed]="store.view() === 'todo'"
          [style.color]="store.view() === 'todo' ? 'var(--text-hi)' : 'var(--text-muted)'" [style.background]="store.view() === 'todo' ? 'var(--text-sep)' : 'transparent'"
          style="border:1px solid var(--border-neutral)" (click)="store.setView('todo')">{{ 'admin.candidates.viewTodo' | translate: { count: store.todoCount() } }}</button>
        <button type="button" class="text-sm px-3 min-h-11 rounded-full" data-testid="candidates-view-vote" [attr.aria-pressed]="store.view() === 'vote'"
          [style.color]="store.view() === 'vote' ? 'var(--text-hi)' : 'var(--text-muted)'" [style.background]="store.view() === 'vote' ? 'var(--text-sep)' : 'transparent'"
          style="border:1px solid var(--border-neutral)" (click)="store.setView('vote')">{{ 'admin.candidates.viewVote' | translate: { count: store.voteCount() } }}</button>
        <button type="button" class="text-sm px-3 min-h-11 rounded-full" data-testid="candidates-view-dismissed" [attr.aria-pressed]="store.view() === 'dismissed'"
          [style.color]="store.view() === 'dismissed' ? 'var(--text-hi)' : 'var(--text-muted)'" [style.background]="store.view() === 'dismissed' ? 'var(--text-sep)' : 'transparent'"
          style="border:1px solid var(--border-neutral)" (click)="store.setView('dismissed')">{{ 'admin.candidates.viewDismissed' | translate: { count: store.dismissedCount() } }}</button>
      </div>

      @if (filtersOpen()) {
        <div id="candidates-filters" class="flex flex-col gap-3 p-3 lg:flex-row lg:flex-wrap lg:items-start lg:gap-x-8" style="background:var(--bg-surface);border:1px solid var(--border-subtle);border-radius:var(--radius-card)" data-testid="candidates-filters">
          <div class="flex flex-col gap-1.5">
            <span class="text-xs" style="color:var(--text-muted)">{{ 'admin.candidates.filterSource' | translate }}</span>
            <div class="flex flex-wrap gap-2" role="group" [attr.aria-label]="'admin.candidates.filterSource' | translate">
              <button type="button" class="text-sm px-3 min-h-11 rounded-full" data-testid="candidates-source-all" [attr.aria-pressed]="store.source() === null"
                [style.color]="store.source() === null ? 'var(--text-hi)' : 'var(--text-muted)'" [style.background]="store.source() === null ? 'var(--text-sep)' : 'transparent'"
                style="border:1px solid var(--border-neutral)" (click)="store.setSource(null)">{{ 'admin.candidates.sourceAll' | translate }}</button>
              @for (s of sources; track s) {
                <button type="button" class="text-sm px-3 min-h-11 rounded-full" [attr.data-testid]="'candidates-source-' + s" [attr.aria-pressed]="store.source() === s"
                  [style.color]="store.source() === s ? 'var(--text-hi)' : 'var(--text-muted)'" [style.background]="store.source() === s ? 'var(--text-sep)' : 'transparent'"
                  style="border:1px solid var(--border-neutral)" (click)="store.setSource(s)">{{ 'admin.candidates.source.' + s | translate }}</button>
              }
            </div>
          </div>
          <label class="flex flex-col gap-1.5">
            <span class="text-xs" style="color:var(--text-muted)">{{ 'admin.candidates.filterPriority' | translate }}</span>
            <select class="app-input w-auto self-start" [value]="store.priority() ?? ''" (change)="setPriority($event)" data-testid="candidates-filter-priority">
              <option value="">{{ 'admin.candidates.priorityAll' | translate }}</option>
              @for (p of priorities; track p) { <option [value]="p">{{ p }}</option> }
              <option value="none">{{ 'admin.candidates.priorityNone' | translate }}</option>
            </select>
          </label>
          <div class="flex flex-col gap-1.5">
            <span class="text-xs" style="color:var(--text-muted)">{{ 'admin.candidates.sortBy' | translate }}</span>
            <div class="flex flex-wrap gap-2" role="group" [attr.aria-label]="'admin.candidates.sortBy' | translate">
              @for (s of sorts; track s) {
                <button type="button" class="text-sm px-3 min-h-11 rounded-full" [attr.data-testid]="'candidates-sort-' + s" [attr.aria-pressed]="store.sort() === s"
                  [style.color]="store.sort() === s ? 'var(--text-hi)' : 'var(--text-muted)'" [style.background]="store.sort() === s ? 'var(--text-sep)' : 'transparent'"
                  style="border:1px solid var(--border-neutral)" (click)="store.setSort(s)">{{ 'admin.candidates.sort.' + s | translate }}</button>
              }
            </div>
          </div>
        </div>
      }

      @if (store.pendingCount() > 0) {
        <p class="text-xs flex flex-wrap items-center gap-x-3" style="color:var(--text-muted)" role="status" data-testid="candidates-reading">
          {{ 'admin.candidates.readingCount' | translate: { count: store.pendingCount() } }}
          <button type="button" class="underline min-h-11" (click)="store.reread()" [disabled]="store.busy()">{{ 'admin.candidates.reread' | translate }}</button>
        </p>
      }

      <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <button type="button" class="text-sm underline min-h-11 px-1" style="color:var(--text-muted)" (click)="store.toggleAllShown()" data-testid="candidates-toggle-all"
          [disabled]="store.view() !== 'dismissed' && store.addableShownIds().length === 0">
          {{ (store.selectedIds().length > 0 ? 'admin.candidates.clearAll' : 'admin.candidates.selectAll') | translate }}
        </button>
        @if (hasPriority()) {
          <p class="text-xs" style="color:var(--text-muted)" data-testid="candidates-legend">{{ 'admin.candidates.legend' | translate }}</p>
        }
      </div>

      @if (store.lastAdd(); as result) {
        <p role="status" class="text-sm" style="color:var(--text-hi)" data-testid="candidates-add-result">{{ 'admin.candidates.addDone' | translate: result }}</p>
      }
      @if (store.lastVote(); as result) {
        <p role="status" class="text-sm" style="color:var(--text-hi)" data-testid="candidates-vote-result">{{
          (result.open ? 'admin.candidates.voteDone' : 'admin.candidates.withdrawDone') | translate: result }}</p>
      }
      @if (actionErrorKey(); as key) {
        <p role="alert" class="text-xs" style="color:var(--text-error)" data-testid="candidates-action-error">{{ key | translate }}</p>
      }

      <app-candidate-list [candidates]="store.shown()" [selectedIds]="store.selectedIds()" [dismissedView]="store.view() === 'dismissed'"
        [activeId]="activeId()" [playing]="player.playing()" [loading]="loadingPreview()" [failedId]="failedId()" [busy]="store.busy()" [videos]="store.videoDetails()" [videosConfigured]="store.videosConfigured()" [videosLoading]="store.videosPending()"
        (selectionToggle)="store.toggleSelection($event)" (listen)="listen($event)" (add)="addOne($event)" (dismiss)="dismissOne($event)" (restore)="restoreOne($event)" (vote)="voteOne($event)" (withdraw)="withdrawOne($event)"
        [videoFlows]="videoFlows()" (watchVideo)="watchVideo($event)" (videoPreviewRequested)="previewVideo($event.id, $event.value)"
        (videoSaveRequested)="saveVideo($event.id, $event.value)" (videoRemoveRequested)="removeVideo($event)" (videoFlowReset)="setFlow($event, null)" />
      @if (store.isFulfilled() && store.shown().length === 0) {
        <app-admin-empty-state testId="candidates-empty" [messageKey]="emptyKey()" />
      }
    </div>
  `,
})
export class CandidatesPage {
  protected readonly store = inject(CandidatesStore);
  protected readonly player = inject(AudioPreviewPlayer);
  private readonly actionBar = inject(AdminActionBar);
  private readonly modal = inject(ModalService);
  private readonly injector = inject(Injector);
  protected readonly errorMessageKey = errorMessageKey;
  protected readonly priorities = CANDIDATE_PRIORITIES;
  protected readonly sources: readonly CandidateSource[] = CANDIDATE_SOURCES;
  protected readonly sorts = CANDIDATE_SORTS;
  protected readonly filtersOpen = signal(false);
  protected readonly actionErrorKey = signal<string | null>(null);
  /** La ligne ouverte : celle dont le lecteur a la clé (l'identifiant du candidat). */
  protected readonly activeId = computed(() => {
    const key = this.player.key();
    return key === null ? null : Number(key);
  });
  /** Son adresse d'extrait est en cours de demande : rien n'est encore chargé dans le lecteur. */
  protected readonly loadingPreview = computed(() => this.activeId() !== null && this.player.url() === null);
  /** Le candidat dont l'extrait n'a pas pu être lu au dernier essai. */
  protected readonly failedId = signal<number | null>(null);
  /** L'étape en cours de « Changer la vidéo » de chaque candidat (aperçu, erreur, appel en attente) : une ligne ne gêne jamais une autre. */
  protected readonly videoFlows = signal<ReadonlyMap<number, VideoFlow>>(new Map());
  /** Le candidat dont la vidéo est ouverte dans la fenêtre du lecteur ; vide dès qu'elle se ferme. */
  protected readonly videoToWatch = signal<number | null>(null);
  protected readonly emptyKey = computed(() => {
    const view = this.store.view();
    if (view === 'todo') return 'admin.candidates.empty';
    return view === 'vote' ? 'admin.candidates.emptyVote' : 'admin.candidates.emptyDismissed';
  });
  /** Un candidat de la liste montrée a une priorité : la légende des lettres a un sens. */
  protected readonly hasPriority = computed(() => this.store.shown().some(c => c.priority !== null));

  constructor() {
    void this.store.load();
    // Un seul lecteur : la ligne ouverte qui quitte la liste (ajoutée, écartée, autre vue) coupe le son.
    effect(() => {
      const id = this.activeId();
      if (id !== null && !this.store.shown().some(c => c.id === id)) untracked(() => this.player.stop());
    });
    // Une sélection remplace la barre de segments de la coque par ses actions groupées.
    effect(() => {
      const count = this.store.selectedIds().length;
      const todo = this.store.view() !== 'dismissed';
      const busy = this.store.busy();
      const addable = this.store.addableSelectedIds().length;
      const votable = this.store.votableSelectedIds().length;
      const withdrawable = this.store.withdrawableSelectedIds().length;
      const voteView = this.store.view() === 'vote';
      untracked(() => {
        if (count === 0) {
          this.actionBar.clear();
          return;
        }
        this.actionBar.set({
          count,
          clear: () => this.store.clearSelection(),
          actions: todo
            ? [
              { id: 'add', labelKey: 'admin.candidates.addBar', labelParams: { count: addable }, variant: 'primary', disabled: busy || addable === 0, run: () => void this.addSelected() },
              voteView
                ? { id: 'withdraw', labelKey: 'admin.candidates.withdrawBar', labelParams: { count: withdrawable }, variant: 'neutral' as const, disabled: busy || withdrawable === 0, run: () => void this.withdrawSelected() }
                : { id: 'vote', labelKey: 'admin.candidates.voteBar', labelParams: { count: votable }, variant: 'neutral' as const, disabled: busy || votable === 0, run: () => void this.voteSelected() },
              { id: 'dismiss', labelKey: 'admin.candidates.dismiss', variant: 'neutral', disabled: busy, run: () => void this.dismiss() },
            ]
            : [{ id: 'restore', labelKey: 'admin.candidates.restore', variant: 'neutral', disabled: busy, run: () => void this.restore() }],
        });
      });
    });
    inject(DestroyRef).onDestroy(() => {
      this.actionBar.clear();
      this.videoDialog?.close();
    });
  }

  protected async addSelected(): Promise<void> {
    this.actionErrorKey.set(this.keyOf(await this.store.addSelected()));
  }

  protected async voteSelected(): Promise<void> {
    this.actionErrorKey.set(this.keyOf(await this.store.voteSelected()));
  }

  protected async withdrawSelected(): Promise<void> {
    this.actionErrorKey.set(this.keyOf(await this.store.withdrawSelected()));
  }

  protected async voteOne(id: number): Promise<void> {
    this.player.stop();
    this.actionErrorKey.set(this.keyOf(await this.store.voteOne(id)));
  }

  protected async withdrawOne(id: number): Promise<void> {
    this.player.stop();
    this.actionErrorKey.set(this.keyOf(await this.store.withdrawOne(id)));
  }

  protected async dismiss(): Promise<void> {
    this.actionErrorKey.set(this.keyOf(await this.store.dismissSelected()));
  }

  protected async restore(): Promise<void> {
    this.actionErrorKey.set(this.keyOf(await this.store.restoreSelected()));
  }

  protected async addOne(id: number): Promise<void> {
    this.player.stop();
    this.actionErrorKey.set(this.keyOf(await this.store.addOne(id)));
  }

  protected async dismissOne(id: number): Promise<void> {
    this.player.stop();
    this.actionErrorKey.set(this.keyOf(await this.store.dismissOne(id)));
  }

  protected async restoreOne(id: number): Promise<void> {
    this.player.stop();
    this.actionErrorKey.set(this.keyOf(await this.store.restoreOne(id)));
  }

  /** La fenêtre du lecteur ouverte, pour la fermer avec la page. */
  private videoDialog: DialogRef<unknown, CandidateVideoDialogComponent> | null = null;

  /**
   * Ouvre le lecteur YouTube du candidat : la vidéo doit être lue par le store et embarquable (sinon rien ne s'ouvre, « Ouvrir sur YouTube » reste
   * le seul recours). L'extrait Deezer est coupé avant (un seul son à la fois, et la fenêtre le dit) ; l'iframe n'existe que dans la fenêtre, donc
   * seulement tant qu'elle est ouverte. Une fenêtre déjà ouverte n'est pas doublée.
   */
  protected watchVideo(candidateId: number): void {
    const video = this.store.videoDetails().get(candidateId);
    if (!video?.embeddable || this.videoDialog !== null) return;
    this.player.stop();
    this.videoToWatch.set(candidateId);
    const ref = this.modal.open<unknown, CandidateVideoDialogData, CandidateVideoDialogComponent>(CandidateVideoDialogComponent, {
      data: { video },
      maxWidth: '42rem',
      injector: this.injector,
    });
    this.videoDialog = ref;
    ref.closed.subscribe(() => {
      this.videoDialog = null;
      this.videoToWatch.set(null);
    });
  }

  /** Pose (ou, avec `null`, oublie) l'étape d'un candidat sans toucher à celles des autres. */
  protected setFlow(candidateId: number, flow: VideoFlow | null): void {
    const next = new Map(this.videoFlows());
    if (flow === null) next.delete(candidateId);
    else next.set(candidateId, flow);
    this.videoFlows.set(next);
  }

  /** L'étape posée par l'appel est toujours celle du candidat : sinon la ligne s'est repliée (ou un autre appel a commencé) et le résultat n'a plus d'endroit où s'afficher. */
  private isCurrent(candidateId: number, started: VideoFlow): boolean {
    return this.videoFlows().get(candidateId) === started;
  }

  /** Lit le lien collé sans rien enregistrer : l'aperçu ou une phrase d'erreur revient dans le bloc YouTube. */
  protected async previewVideo(candidateId: number, value: string): Promise<void> {
    const started: VideoFlow = { candidateId, preview: null, errorKey: null, working: 'preview' };
    this.setFlow(candidateId, started);
    const result = await this.store.previewVideo(value);
    if (!this.isCurrent(candidateId, started)) return;
    if (result.kind === 'error') this.setFlow(candidateId, { candidateId, preview: null, errorKey: errorMessageKey(result.error.code), working: null });
    else if (!result.outcome.ok && result.outcome.refusal === 'notConfigured') this.dropAndRereadVideos(candidateId);
    else if (!result.outcome.ok) this.setFlow(candidateId, { candidateId, preview: null, errorKey: refusalKey(result.outcome.refusal), working: null });
    else this.setFlow(candidateId, { candidateId, preview: result.outcome.value, errorKey: null, working: null });
  }

  /**
   * Retient la vidéo du lien collé ; le store relit ensuite la liste et les vidéos. Réussi, l'étape est oubliée (le bloc referme son champ). YouTube
   * qui n'est plus branché ferme l'étape (le bloc disparaît à la relecture). Un refus passager (YouTube indisponible, quota épuisé) et une erreur d'API
   * (coupure, 500 : rien ne dit que le lien est mauvais) gardent l'aperçu et « C'est le bon » pour réessayer ; un verdict stable (lien invalide, vidéo
   * introuvable) efface l'aperçu.
   */
  protected async saveVideo(candidateId: number, value: string): Promise<void> {
    const preview = this.videoFlows().get(candidateId)?.preview ?? null;
    const started: VideoFlow = { candidateId, preview, errorKey: null, working: 'save' };
    this.setFlow(candidateId, started);
    const result = await this.store.setVideo(candidateId, value);
    if (!this.isCurrent(candidateId, started)) return;
    if (result.kind === 'outcome' && result.outcome.ok) {
      this.setFlow(candidateId, null);
    } else if (result.kind === 'error') {
      this.setFlow(candidateId, { candidateId, preview, errorKey: errorMessageKey(result.error.code), working: null });
    } else if (!result.outcome.ok && result.outcome.refusal === 'notConfigured') {
      this.dropAndRereadVideos(candidateId);
    } else if (!result.outcome.ok) {
      const refusal = result.outcome.refusal;
      const transient = refusal === 'unavailable' || refusal === 'quotaExceeded';
      this.setFlow(candidateId, { candidateId, preview: transient ? preview : null, errorKey: refusalKey(refusal), working: null });
    }
  }

  protected async removeVideo(candidateId: number): Promise<void> {
    const started: VideoFlow = { candidateId, preview: null, errorKey: null, working: 'remove' };
    this.setFlow(candidateId, started);
    const error = await this.store.removeVideo(candidateId);
    if (!this.isCurrent(candidateId, started)) return;
    this.setFlow(candidateId, error === null ? null : { candidateId, preview: null, errorKey: errorMessageKey(error.code), working: null });
  }

  /** YouTube n'est plus branché (clé retirée, interrupteur fermé) : l'étape se ferme et les vidéos sont relues, le bloc disparaît quand `configured` tombe. */
  private dropAndRereadVideos(candidateId: number): void {
    this.setFlow(candidateId, null);
    void this.store.reloadVideos();
  }

  protected setPriority(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.store.setPriority(value === 'A' || value === 'B' || value === 'C' || value === 'none' ? (value as PriorityFilter) : null);
  }

  /**
   * Écoute dans la ligne : l'adresse de l'extrait est demandée à chaque écoute, elle expire au bout de 15 min (piège 14). Un second clic
   * met en pause, une autre ligne coupe la première. Sans adresse (Deezer ne répond pas, plus d'extrait), la ligne le dit.
   */
  protected async listen(candidate: Candidate): Promise<void> {
    const key = String(candidate.id);
    this.failedId.set(null);
    await this.player.listen(key, () => this.store.previewUrl(candidate.id));
    if (this.player.key() === key && this.player.url() === null) {
      this.player.stop();
      this.failedId.set(candidate.id);
    }
  }

  private keyOf(error: AppError | null): string | null {
    return error ? errorMessageKey(error.code) : null;
  }
}

/** La phrase d'un refus attendu de YouTube : les textes sont ceux des codes d'erreur de l'API, une seule table. */
function refusalKey(refusal: VideoRefusal): string {
  const codes: Record<VideoRefusal, string> = {
    invalidLink: 'catalogue.youtube_invalid_link',
    notFound: 'catalogue.youtube_video_not_found',
    unavailable: 'catalogue.youtube_unavailable',
    quotaExceeded: 'catalogue.youtube_quota_exceeded',
    notConfigured: 'catalogue.youtube_not_configured',
  };
  return errorMessageKey(codes[refusal]);
}
