import { ChangeDetectionStrategy, Component, DestroyRef, Injector, computed, effect, inject, signal, untracked } from '@angular/core';
import { DialogRef } from '@angular/cdk/dialog';
import { TranslatePipe } from '@ngx-translate/core';
import { AudioPreviewPlayer } from '../../../core/audio-preview/audio-preview.player';
import { AppError } from '../../../core/errors/app-error';
import { errorMessageKey } from '../../../core/errors/error-messages';
import { AdminLoadErrorComponent } from '../../ui/load-state/admin-load-error.component';
import { AdminActionBar } from '../../data-access/admin-action-bar';
import { CandidateVideoFlowStore } from '../../data-access/candidate-video-flow.store';
import { CandidatesStore } from '../../data-access/candidates.store';
import { ArtistTrack, artistTrackKey, isArtistTrackKey, Candidate, CANDIDATE_PRIORITIES, CANDIDATE_SORTS, CANDIDATE_SOURCES, CandidateSource, PriorityFilter } from '../../domain/candidates';
import { CandidateListComponent } from '../../ui/candidates/candidate-list/candidate-list.component';
import { AdminEmptyStateComponent } from '../../ui/load-state/admin-empty-state.component';
import { HelpBubbleComponent } from '../../../ui/help-bubble/help-bubble.component';
import { ModalService } from '../../../ui/modal/modal.service';
import { CandidateArtistAction, CandidateArtistDialogComponent, CandidateArtistDialogData } from './candidate-artist-dialog/candidate-artist-dialog.component';
import { CandidateVideoDialogComponent, CandidateVideoDialogData } from './candidate-video-dialog/candidate-video-dialog.component';

/**
 * `/admin/a-valider` (onglet « Contenu », page « À valider ») : le sas des morceaux candidats. Les candidats sont lus chez Deezer en
 * arrière-plan et par lots espacés (la liste se rafraîchit seule) ; l'admin écoute chaque extrait (▶ à côté), puis ajoute ou écarte **depuis la ligne** (+ et ✕), ou passe en mode sélection, coche
 * ce qu'il garde et clique « Ajouter » : rien n'entre dans le pool sans un clic. Ce qu'il ne veut pas est écarté, et peut être remis. Plus aucun écran
 * n'y dépose de morceaux : le sas se remplit par le passage de suggestion (bouton « Lancer maintenant » de Sources). Les filtres (origine, priorité) sont repliés derrière un bouton ; un « ? » dit ce que sont les chiffres.
 */
@Component({
  selector: 'app-candidates-page',
  imports: [AdminEmptyStateComponent, TranslatePipe, AdminLoadErrorComponent, CandidateListComponent, HelpBubbleComponent],
  providers: [CandidatesStore, CandidateVideoFlowStore, AudioPreviewPlayer],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block w-full min-w-0' },
  template: `
    <h1 class="sr-only">{{ 'admin.nav.candidates' | translate }}</h1>
    <div class="flex flex-col gap-2.5 w-full max-w-2xl lg:max-w-none">
      @if (store.error(); as error) {
        <app-admin-load-error [messageKey]="errorMessageKey(error.code)" [traceId]="error.traceId" (retry)="store.load()" />
      }

      <div class="relative flex flex-wrap items-center justify-end gap-x-0.5 gap-y-2 lg:gap-x-1 lg:justify-start">
        <div class="flex flex-1 min-w-48 p-0.5 rounded-full lg:flex-none" role="group" style="border:1px solid var(--border-neutral)">
          <button type="button" class="flex-1 min-h-10 px-1.5 lg:px-4 text-xs lg:text-sm rounded-full whitespace-nowrap cursor-pointer" data-testid="candidates-view-todo" [attr.aria-pressed]="store.view() === 'todo'"
            [style.color]="store.view() === 'todo' ? 'var(--text-hi)' : 'var(--text-muted)'" [style.background]="store.view() === 'todo' ? 'var(--text-sep)' : 'transparent'"
            (click)="store.setView('todo')">{{ 'admin.candidates.viewTodo' | translate: { count: store.todoCount() } }}</button>
          <button type="button" class="flex-1 min-h-10 px-1.5 lg:px-4 text-xs lg:text-sm rounded-full whitespace-nowrap cursor-pointer" data-testid="candidates-view-vote" [attr.aria-pressed]="store.view() === 'vote'"
            [style.color]="store.view() === 'vote' ? 'var(--text-hi)' : 'var(--text-muted)'" [style.background]="store.view() === 'vote' ? 'var(--text-sep)' : 'transparent'"
            (click)="store.setView('vote')">{{ 'admin.candidates.viewVote' | translate: { count: store.voteCount() } }}</button>
          <button type="button" class="flex-1 min-h-10 px-1.5 lg:px-4 text-xs lg:text-sm rounded-full whitespace-nowrap cursor-pointer" data-testid="candidates-view-dismissed" [attr.aria-pressed]="store.view() === 'dismissed'"
            [style.color]="store.view() === 'dismissed' ? 'var(--text-hi)' : 'var(--text-muted)'" [style.background]="store.view() === 'dismissed' ? 'var(--text-sep)' : 'transparent'"
            (click)="store.setView('dismissed')">{{ 'admin.candidates.viewDismissed' | translate: { count: store.dismissedCount() } }}</button>
        </div>
        <button type="button" class="relative w-11 min-h-11 inline-flex items-center justify-center cursor-pointer" data-testid="candidates-filters-toggle" [attr.aria-expanded]="filtersOpen()"
          aria-controls="candidates-filters" [attr.aria-label]="'admin.candidates.filters' | translate: { count: store.activeFilterCount() }"
          [style.color]="filtersOpen() || store.activeFilterCount() > 0 ? 'var(--text-hi)' : 'var(--text-muted)'" (click)="filtersOpen.set(!filtersOpen())">
          <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
          @if (store.activeFilterCount() > 0) {
            <span class="absolute top-0.5 right-0 min-w-4 h-4 px-1 rounded-full text-xs leading-4" style="background:var(--text-sep)" aria-hidden="true" data-testid="candidates-filters-count">{{ store.activeFilterCount() }}</span>
          }
        </button>
        <button type="button" class="w-11 min-h-11 inline-flex items-center justify-center rounded-(--radius-button) cursor-pointer" data-testid="candidates-select-toggle" [attr.aria-pressed]="selecting()"
          [attr.aria-label]="'admin.candidates.select' | translate" [title]="'admin.candidates.select' | translate"
          [style.color]="selecting() ? 'var(--text-hi)' : 'var(--text-muted)'" [style.background]="selecting() ? 'var(--text-sep)' : 'transparent'" (click)="toggleSelecting()">
          <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M8 12l3 3 5-6" /></svg>
        </button>
        <app-help-bubble placement="below" [label]="'admin.candidates.figuresHelp.label' | translate">
          @for (line of helpLines; track line) {
            <p>{{ 'admin.candidates.figuresHelp.' + line | translate }}</p>
          }
        </app-help-bubble>
      </div>

      @if (filtersOpen()) {
        <div id="candidates-filters" class="flex flex-col gap-3 p-3 lg:flex-row lg:flex-wrap lg:items-start lg:gap-x-8" style="background:var(--bg-surface);border:1px solid var(--border-subtle);border-radius:var(--radius-card)" data-testid="candidates-filters">
          <div class="flex flex-col gap-1.5">
            <span class="text-xs text-(--text-muted)">{{ 'admin.candidates.filterSource' | translate }}</span>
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
            <span class="text-xs text-(--text-muted)">{{ 'admin.candidates.filterPriority' | translate }}</span>
            <select class="app-input w-auto self-start" [value]="store.priority() ?? ''" (change)="setPriority($event)" data-testid="candidates-filter-priority">
              <option value="">{{ 'admin.candidates.priorityAll' | translate }}</option>
              @for (p of priorities; track p) { <option [value]="p">{{ p }}</option> }
              <option value="none">{{ 'admin.candidates.priorityNone' | translate }}</option>
            </select>
          </label>
          <div class="flex flex-col gap-1.5">
            <span class="text-xs text-(--text-muted)">{{ 'admin.candidates.sortBy' | translate }}</span>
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
        <p class="text-xs flex flex-wrap items-center gap-x-3 text-(--text-muted)" role="status" data-testid="candidates-reading">
          {{ 'admin.candidates.readingCount' | translate: { count: store.pendingCount() } }}
          <button type="button" class="underline min-h-11" (click)="store.reread()" [disabled]="store.busy()">{{ 'admin.candidates.reread' | translate }}</button>
        </p>
      }

      @if (selecting()) {
        <button type="button" class="self-start text-sm underline min-h-11 px-1 text-(--text-muted)" (click)="store.toggleAllShown()" data-testid="candidates-toggle-all"
          [disabled]="store.view() !== 'dismissed' && store.addableShownIds().length === 0">
          {{ (store.selectedIds().length > 0 ? 'admin.candidates.clearAll' : 'admin.candidates.selectAll') | translate }}
        </button>
      }

      @if (store.lastAdd(); as result) {
        <p role="status" class="text-sm text-(--text-hi)" data-testid="candidates-add-result">{{ 'admin.candidates.addDone' | translate: result }}</p>
      }
      @if (store.lastVote(); as result) {
        <p role="status" class="text-sm text-(--text-hi)" data-testid="candidates-vote-result">{{
          (result.open ? 'admin.candidates.voteDone' : 'admin.candidates.withdrawDone') | translate: result }}</p>
      }
      @if (actionErrorKey(); as key) {
        <p role="alert" class="text-xs text-(--text-error)" data-testid="candidates-action-error">{{ key | translate }}</p>
      }

      <app-candidate-list [candidates]="store.shown()" [selecting]="selecting()" [selectedIds]="store.selectedIds()" [dismissedView]="store.view() === 'dismissed'"
        [activeId]="activeId()" [playing]="player.playing()" [loading]="loadingPreview()" [failedId]="failedId()" [busy]="store.busy()" [videos]="store.videoDetails()" [videosConfigured]="store.videosConfigured()" [videosLoading]="store.videosPending()" [videosUnavailable]="store.videosUnavailable()"
        (selectionToggle)="store.toggleSelection($event)" (listen)="listen($event)" (add)="addOne($event)" (dismiss)="dismissOne($event)" (restore)="restoreOne($event)" (vote)="voteOne($event)" (withdraw)="withdrawOne($event)"
        [artistTracks]="store.artistTracks()" [activeKey]="player.key()" [failedKey]="failedKey()" (artistTracksRequested)="store.loadArtistTracks($event)"
        (listenArtistTrack)="listenArtistTrack($event)" (compareRequested)="compare($event)" (rowClosed)="stopArtistTrack()"
        [videoFlows]="flows.flows()" (watchVideo)="watchVideo($event)" (videoPreviewRequested)="flows.preview($event.id, $event.value)"
        (videoSaveRequested)="flows.save($event.id, $event.value)" (videoRemoveRequested)="flows.remove($event)" (videoFlowReset)="flows.reset($event)" />
      @if (store.isFulfilled() && store.shown().length === 0) {
        <app-admin-empty-state testId="candidates-empty" [messageKey]="emptyKey()" />
      }
    </div>
  `,
})
export class CandidatesPage {
  protected readonly store = inject(CandidatesStore);
  protected readonly flows = inject(CandidateVideoFlowStore);
  protected readonly player = inject(AudioPreviewPlayer);
  private readonly actionBar = inject(AdminActionBar);
  private readonly modal = inject(ModalService);
  private readonly injector = inject(Injector);
  protected readonly errorMessageKey = errorMessageKey;
  protected readonly priorities = CANDIDATE_PRIORITIES;
  protected readonly sources: readonly CandidateSource[] = CANDIDATE_SOURCES;
  protected readonly sorts = CANDIDATE_SORTS;
  protected readonly filtersOpen = signal(false);
  /** Le mode sélection : les cases à cocher et « Tout cocher ». En sortir décoche tout. */
  protected readonly selecting = signal(false);
  protected readonly helpLines = ['rank', 'fans', 'views', 'priority'] as const;
  protected readonly actionErrorKey = signal<string | null>(null);
  /** La ligne ouverte : celle dont le lecteur a la clé (l'identifiant du candidat). */
  protected readonly activeId = computed(() => {
    const key = this.player.key();
    // Les morceaux de la liste de l'artiste ont leur propre clé (« artist:… ») : ils ne marquent aucune ligne.
    return key === null || isArtistTrackKey(key) ? null : Number(key);
  });
  /** Son adresse d'extrait est en cours de demande : rien n'est encore chargé dans le lecteur. */
  protected readonly loadingPreview = computed(() => this.activeId() !== null && this.player.url() === null);
  /** Le candidat dont l'extrait n'a pas pu être lu au dernier essai. */
  protected readonly failedId = signal<number | null>(null);
  /** Le candidat sous lequel on écoute un morceau de l'artiste. */
  private readonly artistOwner = signal<number | null>(null);
  /** Le morceau de la liste de l'artiste dont l'extrait n'a pas pu être lu. */
  protected readonly failedKey = signal<string | null>(null);
  protected readonly emptyKey = computed(() => {
    const view = this.store.view();
    if (view === 'todo') return 'admin.candidates.empty';
    return view === 'vote' ? 'admin.candidates.emptyVote' : 'admin.candidates.emptyDismissed';
  });

  constructor() {
    void this.store.load();
    // Un seul lecteur : la ligne ouverte qui quitte la liste (ajoutée, écartée, autre vue) coupe le son.
    effect(() => {
      const id = this.activeId();
      if (id !== null && !this.store.shown().some(c => c.id === id)) untracked(() => this.player.stop());
    });
    // La liste de l'artiste part avec sa ligne (autre vue, filtre, écartement groupé) : son écoute aussi.
    effect(() => {
      const owner = this.artistOwner();
      if (isArtistTrackKey(this.player.key()) && owner !== null && !this.store.shown().some(c => c.id === owner)) {
        untracked(() => this.player.stop());
      }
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
          clear: () => {
            this.store.clearSelection();
            this.selecting.set(false);
          },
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
      this.artistDialog?.close();
    });
  }

  protected toggleSelecting(): void {
    if (this.selecting()) this.store.clearSelection();
    this.selecting.update(value => !value);
  }

  /** Une action groupée qui a tout traité sort du mode sélection : les boutons des lignes reviennent. */
  private leaveSelectionWhenDone(): void {
    if (this.store.selectedIds().length === 0) this.selecting.set(false);
  }

  protected async addSelected(): Promise<void> {
    this.actionErrorKey.set(this.keyOf(await this.store.addSelected()));
    this.leaveSelectionWhenDone();
  }

  protected async voteSelected(): Promise<void> {
    this.actionErrorKey.set(this.keyOf(await this.store.voteSelected()));
    this.leaveSelectionWhenDone();
  }

  protected async withdrawSelected(): Promise<void> {
    this.actionErrorKey.set(this.keyOf(await this.store.withdrawSelected()));
    this.leaveSelectionWhenDone();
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
    this.leaveSelectionWhenDone();
  }

  protected async restore(): Promise<void> {
    this.actionErrorKey.set(this.keyOf(await this.store.restoreSelected()));
    this.leaveSelectionWhenDone();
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
   * seulement tant qu'elle est ouverte. Une fenêtre déjà ouverte n'est pas doublée ; son état est `videoDialog`.
   */
  protected watchVideo(candidateId: number): void {
    const video = this.store.videoDetails().get(candidateId);
    if (!video?.embeddable || this.videoDialog !== null) return;
    this.player.stop();
    const ref = this.modal.open<unknown, CandidateVideoDialogData, CandidateVideoDialogComponent>(CandidateVideoDialogComponent, {
      data: { video },
      maxWidth: '42rem',
      panelClass: 'app-video-dialog-panel',
      injector: this.injector,
    });
    this.videoDialog = ref;
    ref.closed.subscribe(() => {
      this.videoDialog = null;
    });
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
    if (!(await this.player.tryListen(key, () => this.store.previewUrl(candidate.id)))) this.failedId.set(candidate.id);
  }

  protected async listenArtistTrack({ candidateId, track }: { candidateId: number; track: ArtistTrack }): Promise<void> {
    this.artistOwner.set(candidateId);
    const key = artistTrackKey(track);
    this.failedKey.set(null);
    if (!(await this.player.tryListen(key, () => this.store.artistPreviewUrl(track)))) this.failedKey.set(key);
  }

  protected stopArtistTrack(): void {
    if (isArtistTrackKey(this.player.key())) this.player.stop();
  }

  /** La fenêtre « Comparer » du téléphone : le candidat, les morceaux de l'artiste, puis Écarter ou Ajouter. */
  protected compare(candidateId: number): void {
    this.player.stop();
    void this.store.loadArtistTracks(candidateId);
    const ref = this.modal.openSheet<CandidateArtistAction, CandidateArtistDialogData, CandidateArtistDialogComponent>(CandidateArtistDialogComponent, {
      data: { candidateId },
      injector: this.injector,
      closeOnBack: true,
    });
    this.artistDialog = ref;
    ref.closed.subscribe(action => {
      this.artistDialog = null;
      this.player.stop();
      if (action === 'add') void this.addOne(candidateId);
      else if (action === 'dismiss') void this.dismissOne(candidateId);
    });
  }

  private artistDialog: DialogRef<CandidateArtistAction, CandidateArtistDialogComponent> | null = null;

  private keyOf(error: AppError | null): string | null {
    return error ? errorMessageKey(error.code) : null;
  }
}
