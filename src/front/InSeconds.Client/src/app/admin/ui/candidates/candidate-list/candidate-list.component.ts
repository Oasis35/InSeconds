import { ChangeDetectionStrategy, Component, effect, input, output, signal, untracked } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../../ui/button/button.component';
import { Candidate, isAddable, isVotable, voteTotal } from '../../../domain/candidates';

const PREVIEW_SECONDS = 30;

/** L'action d'une ligne qui attend la fin de son appel. */
type RowAction = 'add' | 'dismiss' | 'restore' | 'vote' | 'withdraw';

/**
 * La liste du sas « À valider » : une ligne par candidat. À gauche, la case à cocher (on ne coche que ce qu'on peut ajouter) puis un ▶ qui écoute
 * un extrait tout frais **dans la ligne** (à la place de la pochette : aucune image de Deezer n'est montrée ni gardée), au milieu le titre,
 * l'artiste, l'année, l'origine du candidat (« Contributeur · pseudo » pour une proposition, puis « proposé par N » quand plusieurs comptes l'ont proposé) et ce qui empêche l'ajout le cas échéant, la priorité (A, B, C).
 * Chaque ligne porte en permanence « Ajouter » (ambre) et « Écarter » (« Remettre » dans les écartés), au contenu, jamais étirés : à droite de la rangée
 * sur PC (colonnes alignées), sur une seconde rangée sous `lg`. La ligne qu'on écoute s'ouvre en carte (filet cyan : c'est le son) et montre en plus
 * la progression (une barre courte et le temps écoulé). La page n'a qu'un lecteur : une seule ligne est ouverte à la fois.
 */
@Component({
  selector: 'app-candidate-list',
  imports: [TranslatePipe, ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="flex flex-col" data-testid="candidates-list">
      @for (c of candidates(); track c.id) {
        <li class="flex flex-wrap lg:grid lg:grid-cols-[auto_auto_minmax(0,1fr)_11rem_auto_auto] items-center gap-x-3 gap-y-1 lg:gap-y-0 py-2 px-2" data-testid="candidate" [attr.data-active]="c.id === activeId() ? 'true' : null"
          style="border-width:1px;border-style:solid"
          [style.border-color]="c.id === activeId() ? 'rgb(var(--rgb-accent-2) / 0.5)' : 'transparent'"
          [style.border-top-color]="c.id === activeId() ? 'rgb(var(--rgb-accent-2) / 0.5)' : 'var(--border-subtle)'"
          [style.border-radius]="c.id === activeId() ? 'var(--radius-card)' : '0'"
          [style.background]="c.id === activeId() ? 'var(--bg-surface)' : 'transparent'">
          <label class="shrink-0 lg:col-start-1 lg:row-start-1 lg:row-span-2 min-h-11 min-w-11 inline-flex items-center justify-center cursor-pointer">
            <input type="checkbox" class="w-6 h-6 cursor-pointer disabled:opacity-30" [disabled]="(!addable(c) && !c.inVote && !dismissedView()) || isPressed(c)"
              [checked]="selectedIds().includes(c.id)" (change)="selectionToggle.emit(c.id)" [attr.aria-label]="label(c)" data-testid="candidate-check" />
          </label>
          <button type="button" (click)="listen.emit(c)" [disabled]="c.status !== 'ready' || c.preview === 'missing' || isPressed(c)"
            class="min-h-11 min-w-11 inline-flex items-center justify-center rounded-full shrink-0 lg:col-start-2 lg:row-start-1 lg:row-span-2 disabled:opacity-30"
            style="color:var(--color-accent-2);border:1px solid rgb(var(--rgb-accent-2) / 0.4)"
            [title]="(c.id === activeId() && playing() ? 'admin.candidates.pauseTitle' : 'admin.pool.listenTitle') | translate"
            [attr.aria-label]="(c.id === activeId() && playing() ? 'admin.candidates.pauseTitle' : 'admin.pool.listenTitle') | translate"
            data-testid="candidate-listen">{{ c.id === activeId() && playing() ? '❚❚' : '▶' }}</button>
          <span class="flex-1 min-w-0 flex flex-col lg:col-start-3 lg:row-start-1">
            @if (c.status === 'ready') {
              <span class="text-sm lg:truncate" style="color:var(--text-hi)">{{ c.title }}</span>
              <span class="truncate text-xs" style="color:var(--text-muted)">{{ c.artist }}@if (c.releaseYear) { · {{ c.releaseYear }}}</span>
            } @else {
              <span class="truncate text-sm" style="color:var(--text-muted)">{{ c.deezerTrackId }}</span>
            }
            <span class="mt-0.5 flex flex-wrap gap-1">
              <span class="text-xs px-2 py-0.5 rounded-full whitespace-nowrap max-w-full truncate" style="color:var(--text-muted);border:1px solid var(--border-neutral)" data-testid="candidate-source">{{
                (c.source === 'contributor' && c.proposedBy ? 'admin.candidates.sourceBy' : 'admin.candidates.source.' + c.source) | translate: { pseudo: c.proposedBy } }}</span>
              @if (c.proposalCount > 1) {
                <span class="text-xs px-2 py-0.5 rounded-full whitespace-nowrap" style="color:var(--text-muted);border:1px solid var(--border-neutral)" data-testid="candidate-proposals">{{
                  'admin.candidates.proposedBy' | translate: { count: c.proposalCount } }}</span>
              }
            </span>
            @if (note(c); as key) {
              <span class="text-xs" [style.color]="warning(c) ? 'var(--text-error)' : 'var(--text-muted)'" data-testid="candidate-note">{{ key | translate }}</span>
            }
          </span>
          @if (c.priority) {
            <span class="shrink-0 w-7 text-center text-xs py-0.5 rounded-full lg:col-start-5 lg:row-start-1 lg:row-span-2 lg:self-center" style="color:var(--text-muted);border:1px solid var(--border-neutral)" data-testid="candidate-priority"
              [attr.aria-label]="'admin.candidates.priorityLabel' | translate: { priority: c.priority }">{{ c.priority }}</span>
          } @else {
            <span class="hidden lg:block shrink-0 w-7 lg:col-start-5 lg:row-start-1 lg:row-span-2 lg:self-center" aria-hidden="true"></span>
          }
          <div class="basis-full flex items-center gap-2 lg:contents">
            @if (c.id === activeId()) {
              <div class="min-w-0 flex items-center gap-2 lg:col-start-4 lg:row-start-1 lg:row-span-2" data-testid="candidate-card">
                @if (loading()) {
                  <span class="text-xs" style="color:var(--text-muted)" role="status" data-testid="candidate-loading">{{ 'admin.candidates.loadingPreview' | translate }}</span>
                } @else {
                  <span class="w-20 lg:w-32 shrink-0 rounded-full h-1" style="background:var(--bg-inactive)" role="progressbar" [attr.aria-valuenow]="progress()" aria-valuemin="0" aria-valuemax="100"
                    [attr.aria-label]="'admin.candidates.progress' | translate" data-testid="candidate-progress">
                    <span class="block h-1 rounded-full" style="background:var(--color-accent-2)" [style.width.%]="progress()"></span>
                  </span>
                  <span class="text-xs tabular-nums" style="color:var(--text-muted)" data-testid="candidate-elapsed">{{ elapsed() }}</span>
                }
              </div>
            } @else {
              <span class="hidden lg:block lg:col-start-4 lg:row-start-1" aria-hidden="true"></span>
            }
            <span class="ml-auto flex flex-wrap justify-end gap-2 lg:ml-0 lg:col-start-6 lg:row-start-1 lg:row-span-2 lg:self-center" data-testid="candidate-actions" [attr.aria-busy]="isPressed(c) ? 'true' : null">
              @if (dismissedView()) {
                <button type="button" appButton variant="neutral" size="sm" class="shrink-0 min-w-24" style="min-height:2.75rem" [disabled]="busy()" (click)="press(c.id, 'restore')" data-testid="candidate-restore">{{ (isPressed(c) ? 'admin.candidates.working' : 'admin.candidates.restoreOne') | translate }}</button>
              } @else {
                <button type="button" appButton variant="accent" size="sm" class="shrink-0 min-w-24" style="min-height:2.75rem" [disabled]="busy() || !addable(c)" (click)="press(c.id, 'add')" data-testid="candidate-add">{{ (isPressed(c, 'add') ? 'admin.candidates.working' : 'admin.candidates.addOne') | translate }}</button>
                @if (c.inVote) {
                  <button type="button" appButton variant="neutral" size="sm" class="shrink-0 min-w-20" style="min-height:2.75rem" [disabled]="busy()" (click)="press(c.id, 'withdraw')" data-testid="candidate-withdraw">{{ (isPressed(c, 'withdraw') ? 'admin.candidates.working' : 'admin.candidates.withdrawOne') | translate }}</button>
                } @else {
                  <button type="button" appButton variant="neutral" size="sm" class="shrink-0 min-w-20" style="min-height:2.75rem" [disabled]="busy() || !votable(c)" (click)="press(c.id, 'vote')" data-testid="candidate-vote">{{ (isPressed(c, 'vote') ? 'admin.candidates.working' : 'admin.candidates.voteOne') | translate }}</button>
                }
                <button type="button" appButton variant="neutral" size="sm" class="shrink-0 min-w-24" style="min-height:2.75rem" [disabled]="busy()" (click)="press(c.id, 'dismiss')" data-testid="candidate-dismiss">{{ (isPressed(c, 'dismiss') ? 'admin.candidates.working' : 'admin.candidates.dismiss') | translate }}</button>
              }
            </span>
          </div>
          @if (c.inVote && !dismissedView()) {
            <div class="basis-full flex flex-col gap-1 px-2 lg:pl-[7.5rem]" data-testid="candidate-votes" [attr.data-ready]="c.voteResultReady ? 'true' : 'false'">
              @if (total(c) > 0) {
                <span class="flex h-1.5 rounded-full overflow-hidden" style="background:var(--bg-inactive)" aria-hidden="true" [style.opacity]="c.voteResultReady ? 1 : 0.45">
                  <span [style.flex-grow]="c.votes.yes" style="background:var(--color-success)"></span>
                  <span [style.flex-grow]="c.votes.no" style="background:var(--color-fail)"></span>
                  <span [style.flex-grow]="c.votes.unknown" style="background:var(--text-slate)"></span>
                </span>
              }
              <span class="text-xs tabular-nums" [style.color]="c.voteResultReady ? 'var(--text-hi)' : 'var(--text-muted)'" data-testid="candidate-vote-totals">{{
                'admin.candidates.voteTotals' | translate: { yes: c.votes.yes, no: c.votes.no, unknown: c.votes.unknown } }}</span>
              @if (!c.voteResultReady) {
                <span class="text-xs" style="color:var(--text-muted)" data-testid="candidate-vote-few">{{ 'admin.candidates.voteTooFew' | translate: { count: total(c) } }}</span>
              }
            </div>
          }
        </li>
      }
    </ul>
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
  /** L'avancement de l'extrait de la ligne ouverte, de 0 à 100. */
  readonly progress = input(0);
  /** L'adresse de l'extrait de la ligne ouverte est en cours de demande. */
  readonly loading = input(false);
  /** Le candidat dont l'extrait n'a pas pu être lu au dernier essai, `null` si aucun. */
  readonly failedId = input<number | null>(null);
  /** Une action est en cours d'envoi : les boutons attendent. */
  readonly busy = input(false);
  readonly selectionToggle = output<number>();
  readonly listen = output<Candidate>();
  readonly add = output<number>();
  readonly dismiss = output<number>();
  readonly restore = output<number>();
  readonly vote = output<number>();
  readonly withdraw = output<number>();

  protected addable = isAddable;
  protected votable = isVotable;
  protected total(candidate: Candidate): number {
    return voteTotal(candidate.votes);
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

  /**
   * Le temps écoulé, en horloge « 0:12 » (choix voulu, plus lisible que « 12 s » sous une barre). Déduit de l'avancement sur 30 s, la durée d'un
   * extrait Deezer (piège 47) : un extrait plus court se lit approximativement.
   */
  protected elapsed(): string {
    const seconds = Math.min(PREVIEW_SECONDS, Math.floor((this.progress() * PREVIEW_SECONDS) / 100));
    return `0:${String(seconds).padStart(2, '0')}`;
  }

  protected label(candidate: Candidate): string {
    return candidate.status === 'ready' ? `${candidate.artist} - ${candidate.title}` : String(candidate.deezerTrackId);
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
