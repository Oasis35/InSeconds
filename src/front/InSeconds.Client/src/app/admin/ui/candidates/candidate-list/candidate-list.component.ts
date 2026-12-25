import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, effect, input, output, signal, untracked } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../../ui/button/button.component';
import { Candidate, hasIndicatorDetail, isAddable, isVotable, recordingTags, togglesFromTitle } from '../../../domain/candidates';
import { VideoDetail, VideoFlow } from '../../../domain/videos';
import { CandidateIndicatorsComponent } from '../candidate-indicators/candidate-indicators.component';
import { CandidateRowMenuComponent } from '../candidate-row-menu/candidate-row-menu.component';

/** L'action d'une ligne qui attend la fin de son appel. */
type RowAction = 'add' | 'dismiss' | 'restore' | 'vote' | 'withdraw';

/**
 * La liste du sas « À valider » : une ligne par candidat, **sur une seule rangée** (la hauteur d'une ligne ne grandit pas avec les données). Au milieu,
 * le titre, l'artiste suivi de l'origine du candidat (« via Deezer », « proposé par pseudo », « ajout manuel », puis, au téléphone, la priorité) et ce qui empêche l'ajout le cas échéant ; puis la **bande d'indicateurs** (`CandidateIndicatorsComponent` : « nos joueurs » et Deezer, dépliables
 * en détails sous la ligne). Sur PC, de gauche à droite : la case à cocher (on ne coche que ce qu'on peut ajouter), le ▶ qui écoute un extrait tout frais
 * **dans la ligne** (à la place de la pochette : aucune image de Deezer n'est montrée ni gardée), « Ajouter » (nommé), puis Au vote ou Retirer et Écarter
 * en boutons icônes de 44 px, le texte, la bande et la priorité. Au téléphone : la case, le ▶, le texte, la pastille, « + » et un menu « ⋯ »
 * (`CandidateRowMenuComponent` : Au vote ou Retirer, Écarter). Aucune barre de lecture : le ▶ passe en ❚❚ pendant l'écoute. La page n'a qu'un lecteur.
 */
@Component({
  selector: 'app-candidate-list',
  imports: [NgTemplateOutlet, TranslatePipe, ButtonComponent, CandidateIndicatorsComponent, CandidateRowMenuComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="flex flex-col" data-testid="candidates-list">
      @for (c of candidates(); track c.id) {
        <li class="grid grid-cols-[auto_auto_minmax(0,1fr)_auto_auto] lg:grid-cols-[auto_auto_auto_minmax(0,1fr)_auto] xl:grid-cols-[auto_auto_auto_minmax(0,1fr)_auto_auto] items-center gap-x-1 lg:gap-x-2 xl:gap-x-3 py-1 lg:py-2 px-1 lg:px-2" data-testid="candidate" [attr.data-active]="c.id === activeId() ? 'true' : null"
          style="border-top:1px solid var(--border-subtle)">
          <label class="shrink-0 col-start-1 row-start-1 min-h-11 min-w-11 inline-flex items-center justify-center cursor-pointer">
            <input type="checkbox" class="w-5 h-5 lg:w-6 lg:h-6 cursor-pointer disabled:opacity-30" [disabled]="(!addable(c) && !c.inVote && !dismissedView()) || isPressed(c)"
              [checked]="selectedIds().includes(c.id)" (change)="selectionToggle.emit(c.id)" [attr.aria-label]="label(c)" data-testid="candidate-check" />
          </label>
          <button type="button" (click)="listen.emit(c)" [disabled]="c.status !== 'ready' || c.preview === 'missing' || isPressed(c)"
            class="min-h-11 min-w-11 inline-flex items-center justify-center rounded-full shrink-0 col-start-2 row-start-1 disabled:opacity-30"
            style="color:var(--color-accent-2);border:1px solid rgb(var(--rgb-accent-2) / 0.4)"
            [title]="(c.id === activeId() && playing() ? 'admin.candidates.pauseTitle' : 'admin.pool.listenTitle') | translate"
            [attr.aria-label]="(c.id === activeId() && playing() ? 'admin.candidates.pauseTitle' : 'admin.pool.listenTitle') | translate"
            data-testid="candidate-listen">{{ c.id === activeId() && loading() ? '…' : c.id === activeId() && playing() ? '❚❚' : '▶' }}</button>
          @if (titleToggles(c) || isOpen(c.id)) {
            <button type="button" class="min-w-0 min-h-11 flex flex-col justify-center text-left col-start-3 row-start-1 px-1 lg:px-0 lg:col-start-4" [attr.aria-expanded]="isOpen(c.id)" (click)="toggleOpen(c.id)" data-testid="candidate-title-toggle">
              <ng-container [ngTemplateOutlet]="titleBlock" [ngTemplateOutletContext]="{ c }" />
            </button>
          } @else {
            <span class="min-w-0 flex flex-col col-start-3 row-start-1 px-1 lg:px-0 lg:col-start-4">
              <ng-container [ngTemplateOutlet]="titleBlock" [ngTemplateOutletContext]="{ c }" />
            </span>
          }
          @if (c.priority) {
            <span class="hidden xl:block shrink-0 w-7 text-center text-xs py-0.5 rounded-full xl:col-start-6 xl:row-start-1" style="color:var(--text-muted);border:1px solid var(--border-neutral)" data-testid="candidate-priority"
              [attr.aria-label]="'admin.candidates.priorityLabel' | translate: { priority: c.priority }">{{ c.priority }}</span>
          } @else {
            <span class="hidden xl:block shrink-0 w-7 xl:col-start-6 xl:row-start-1" aria-hidden="true"></span>
          }
          @if (hasIndicators(c)) {
            <app-candidate-indicators [candidate]="c" [video]="videos().get(c.id) ?? null" [videosConfigured]="videosConfigured()" [videosLoading]="videosLoading()" [videosUnavailable]="videosUnavailable()" [open]="isOpen(c.id)" (toggled)="toggleOpen(c.id)"
              [videoFlow]="videoFlows().get(c.id) ?? null"
              (watchVideo)="watchVideo.emit(c.id)" (videoPreviewRequested)="videoPreviewRequested.emit({ id: c.id, value: $event })" (videoSaveRequested)="videoSaveRequested.emit({ id: c.id, value: $event })"
              (videoRemoveRequested)="videoRemoveRequested.emit(c.id)" (videoFlowReset)="videoFlowReset.emit(c.id)" />
          }
          <span class="col-start-5 row-start-1 lg:col-start-3 flex gap-1 lg:gap-2" data-testid="candidate-actions" [attr.aria-busy]="isPressed(c) ? 'true' : null">
            @if (dismissedView()) {
              <button type="button" appButton variant="neutral" size="sm" class="shrink-0 w-11" style="min-height:2.75rem;min-width:0;padding:0" [disabled]="busy()" (click)="press(c.id, 'restore')"
                [title]="(isPressed(c, 'restore') ? 'admin.candidates.working' : 'admin.candidates.restoreOne') | translate" [attr.aria-label]="(isPressed(c, 'restore') ? 'admin.candidates.working' : 'admin.candidates.restoreOne') | translate" data-testid="candidate-restore">
                <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 7L4 12l5 5M4 12h11a5 5 0 0 1 0 10" /></svg>
              </button>
            } @else {
              <button type="button" appButton variant="accent" size="sm" class="shrink-0 gap-1.5 lg:px-3" style="min-height:2.75rem;min-width:2.75rem;padding:0 0.625rem" [disabled]="busy() || !addable(c)" (click)="press(c.id, 'add')"
                [title]="(isPressed(c, 'add') ? 'admin.candidates.working' : 'admin.candidates.addOne') | translate" [attr.aria-label]="(isPressed(c, 'add') ? 'admin.candidates.working' : 'admin.candidates.addOne') | translate" data-testid="candidate-add">
                <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                <span class="hidden xl:inline text-sm">{{ 'admin.candidates.addOne' | translate }}</span>
              </button>
              <span class="hidden lg:contents">
              @if (c.inVote) {
                <button type="button" appButton variant="neutral" size="sm" class="shrink-0 w-11" style="min-height:2.75rem;min-width:0;padding:0" [disabled]="busy()" (click)="press(c.id, 'withdraw')"
                [title]="(isPressed(c, 'withdraw') ? 'admin.candidates.working' : 'admin.candidates.withdrawOne') | translate" [attr.aria-label]="(isPressed(c, 'withdraw') ? 'admin.candidates.working' : 'admin.candidates.withdrawOne') | translate" data-testid="candidate-withdraw">
                <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 7L4 12l5 5M4 12h11a5 5 0 0 1 0 10" /></svg>
              </button>
              } @else {
                <button type="button" appButton variant="neutral" size="sm" class="shrink-0 w-11" style="min-height:2.75rem;min-width:0;padding:0" [disabled]="busy() || !votable(c)" (click)="press(c.id, 'vote')"
                [title]="(isPressed(c, 'vote') ? 'admin.candidates.working' : 'admin.candidates.voteOne') | translate" [attr.aria-label]="(isPressed(c, 'vote') ? 'admin.candidates.working' : 'admin.candidates.voteOne') | translate" data-testid="candidate-vote">
                <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 14h18v6H3zM7 14V10M17 14V10" /><path d="M9 4h6v6H9z" /><path d="M10.5 7l1.2 1.2L14 5.8" /></svg>
              </button>
              }
              <button type="button" appButton variant="neutral" size="sm" class="shrink-0 w-11" style="min-height:2.75rem;min-width:0;padding:0" [disabled]="busy()" (click)="press(c.id, 'dismiss')"
                [title]="(isPressed(c, 'dismiss') ? 'admin.candidates.working' : 'admin.candidates.dismiss') | translate" [attr.aria-label]="(isPressed(c, 'dismiss') ? 'admin.candidates.working' : 'admin.candidates.dismiss') | translate" data-testid="candidate-dismiss">
                <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
              </span>
              <app-candidate-row-menu class="lg:hidden" [inVote]="c.inVote" [votable]="votable(c)" [busy]="busy()"
                (vote)="press(c.id, 'vote')" (withdraw)="press(c.id, 'withdraw')" (dismiss)="press(c.id, 'dismiss')" />
            }
          </span>
        </li>
      }
    </ul>
    <ng-template #titleBlock let-c="c">
            @if (c.status === 'ready') {
              <span class="text-sm line-clamp-2 lg:line-clamp-1 text-(--text-hi)">{{ c.title }}</span>
              <span class="truncate text-xs text-(--text-muted)">{{ c.artist }}@if (c.releaseYear !== null) { · <span data-testid="candidate-year-line">{{ c.releaseYear }}</span>} · <span data-testid="candidate-source">{{ originKey(c) | translate: { pseudo: c.proposedBy } }}</span>@if (c.priority) { <span class="xl:hidden"> · {{ c.priority }}</span> }</span>
            } @else {
              <span class="truncate text-sm text-(--text-muted)">{{ c.deezerTrackId }}</span>
              <span class="truncate text-xs text-(--text-muted)" data-testid="candidate-source">{{ originKey(c) | translate: { pseudo: c.proposedBy } }}</span>
            }
            @if (tags(c).length > 0) {
              <span class="flex items-center gap-1 text-xs" style="color:var(--color-warn)" data-testid="candidate-recording-tags">
                <img src="logos/musicbrainz-icon.svg" alt="" aria-hidden="true" class="block h-3.5 w-auto shrink-0" />
                <span class="sr-only">{{ 'admin.candidates.dataSource.musicbrainz' | translate }}</span>
                @for (tag of tags(c); track tag; let first = $first) {
                  @if (!first) { <span aria-hidden="true">·</span> }
                  <span>{{ 'admin.candidates.recording.' + tag | translate }}</span>
                }
              </span>
            }
            @if (note(c); as key) {
              <span class="text-xs" [style.color]="warning(c) ? 'var(--text-error)' : 'var(--text-muted)'" data-testid="candidate-note">{{ key | translate }}</span>
            }
    </ng-template>
  `,
})
export class CandidateListComponent {
  readonly candidates = input.required<readonly Candidate[]>();
  readonly selectedIds = input<readonly number[]>([]);
  /** La vue « Écartés » : tout se coche (pour les remettre), même ce qui n'est pas ajoutable. */
  readonly dismissedView = input(false);
  /** Le candidat dont la ligne est ouverte (celui qu'on écoute), `null` si aucun. */
  readonly activeId = input<number | null>(null);
  /** Le son de la ligne ouverte joue (sinon il est en pause, ou pas encore chargé). */
  readonly playing = input(false);
  /** L'adresse de l'extrait de la ligne qu'on écoute est en cours de demande : le ▶ affiche « … ». */
  readonly loading = input(false);
  /** Le candidat dont l'extrait n'a pas pu être lu au dernier essai, `null` si aucun. */
  readonly failedId = input<number | null>(null);
  /** Une action est en cours d'envoi : les boutons attendent. */
  readonly busy = input(false);
  /** Les détails des vidéos YouTube, par candidat. */
  readonly videos = input<ReadonlyMap<number, VideoDetail>>(new Map());
  /** YouTube est branché : sinon la ligne n'a rien de YouTube. */
  readonly videosConfigured = input(false);
  /** Les détails ne sont pas disponibles pour l'instant (YouTube ne répond pas) : les pastilles attendent en barre grise. */
  readonly videosLoading = input(false);
  /** YouTube n'a pas répondu à la dernière lecture des vidéos. */
  readonly videosUnavailable = input(false);
  /** L'étape en cours de « Changer la vidéo », par candidat : deux lignes ne se gênent pas. */
  readonly videoFlows = input<ReadonlyMap<number, VideoFlow>>(new Map());
  readonly selectionToggle = output<number>();
  /** Les actions du bloc YouTube du panneau d'un candidat. */
  readonly watchVideo = output<number>();
  readonly videoPreviewRequested = output<{ id: number; value: string }>();
  readonly videoSaveRequested = output<{ id: number; value: string }>();
  readonly videoRemoveRequested = output<number>();
  /** L'étape d'un candidat est à oublier : son champ s'ouvre ou se referme, ou sa ligne se replie. */
  readonly videoFlowReset = output<number>();
  readonly listen = output<Candidate>();
  readonly add = output<number>();
  readonly dismiss = output<number>();
  readonly restore = output<number>();
  readonly vote = output<number>();
  readonly withdraw = output<number>();

  protected addable = isAddable;
  protected tags = recordingTags;
  protected votable = isVotable;

  /** Les cartes dont la bande d'indicateurs est dépliée (plusieurs peuvent l'être : chacune garde la sienne). */
  private readonly opened = signal<ReadonlySet<number>>(new Set());

  /** Le candidat a de quoi montrer une bande : au moins une source avec une donnée. */
  protected hasIndicators(candidate: Candidate): boolean {
    return candidate.status === 'ready' && hasIndicatorDetail(candidate, this.videosConfigured());
  }

  /** Le titre déplie la carte (téléphone, aucune bande à toucher) : voir `togglesFromTitle`. Une carte dépliée se replie aussi par son titre : la pastille YouTube qui servait de bouton est masquée dépliée. */
  protected titleToggles(candidate: Candidate): boolean {
    return togglesFromTitle(candidate, this.videosConfigured());
  }

  protected isOpen(id: number): boolean {
    return this.opened().has(id);
  }

  protected toggleOpen(id: number): void {
    const next = new Set(this.opened());
    if (next.delete(id)) this.videoFlowReset.emit(id);
    else next.add(id);
    this.opened.set(next);
  }

  /** Le bouton pressé et sa ligne : ils attendent la fin de l'appel (un second clic ne part pas). */
  private readonly pressed = signal<{ id: number; kind: RowAction } | null>(null);

  constructor() {
    effect(() => {
      if (!this.busy()) untracked(() => this.pressed.set(null));
    });
  }

  protected press(id: number, kind: RowAction): void {
    if (this.busy()) return;
    this.pressed.set({ id, kind });
    if (kind === 'add') this.add.emit(id);
    else if (kind === 'vote') this.vote.emit(id);
    else if (kind === 'withdraw') this.withdraw.emit(id);
    else if (kind === 'dismiss') this.dismiss.emit(id);
    else this.restore.emit(id);
  }

  protected isPressed(candidate: Candidate, kind?: RowAction): boolean {
    const pressed = this.pressed();
    return this.busy() && pressed !== null && pressed.id === candidate.id && (kind === undefined || pressed.kind === kind);
  }

  protected label(candidate: Candidate): string {
    return candidate.status === 'ready' ? `${candidate.artist} - ${candidate.title}` : String(candidate.deezerTrackId);
  }

  /** La clé de l'origine du candidat, dite sur la ligne de l'artiste (jamais confondue avec la source d'une donnée) : « via Deezer », « proposé par … », « ajout manuel ». */
  protected originKey(candidate: Candidate): string {
    if (candidate.source === 'contributor') return candidate.proposedBy ? 'admin.candidates.origin.contributorBy' : 'admin.candidates.origin.contributor';
    return `admin.candidates.origin.${candidate.source}`;
  }

  /** Ce qui explique qu'on ne puisse pas ajouter le candidat ; `null` quand rien n'est à dire. */
  protected note(candidate: Candidate): string | null {
    if (candidate.isAdding) return 'admin.candidates.adding';
    if (candidate.inCatalogue) return 'admin.candidates.inCatalogue';
    if (candidate.status === 'pending') return 'admin.candidates.reading';
    if (candidate.status === 'not_found') return 'admin.candidates.notFound';
    if (candidate.preview === 'missing') return 'admin.candidates.noPreview';
    if (candidate.id === this.failedId()) return 'admin.candidates.listenFailed';
    return null;
  }

  protected warning(candidate: Candidate): boolean {
    return candidate.status === 'not_found' || candidate.preview === 'missing' || candidate.id === this.failedId();
  }
}
