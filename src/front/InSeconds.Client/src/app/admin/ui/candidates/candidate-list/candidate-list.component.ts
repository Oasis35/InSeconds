import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, effect, input, output, signal, untracked } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../../ui/button/button.component';
import { Candidate, hasIndicatorDetail, hasVoteAction, isAddable, isVotable, recordingTags, voteTotal, ArtistTrack, ArtistTracksState, hasArtistCompare,
} from '../../../domain/candidates';
import { VideoDetail, VideoFlow } from '../../../domain/videos';
import { CandidateArtistTracksComponent } from '../candidate-artist-tracks/candidate-artist-tracks.component';
import { CandidateIndicatorsComponent } from '../candidate-indicators/candidate-indicators.component';
import { CandidateFiguresComponent } from '../candidate-figures/candidate-figures.component';

/** L'action d'une ligne qui attend la fin de son appel. */
type RowAction = 'add' | 'dismiss' | 'restore' | 'vote' | 'withdraw';

/**
 * La liste du sas « À valider », serrée : une ligne par candidat. Le ▶ écoute un extrait tout frais **dans la ligne** (aucune image de Deezer
 * n'est montrée ni gardée), puis le titre, l'artiste et l'année, les chiffres Deezer et YouTube (`CandidateFiguresComponent`), ce qui empêche
 * l'ajout, la reprise ou le live, et pour un contributeur ou un vote la ligne bleu glace ; à droite « Écarter » (✕) puis « Ajouter » (+), en
 * boutons icônes de 44 px. Sur PC, le titre est devant, les chiffres en colonnes et « Au vote » (ou « Retirer ») en direct ; au téléphone, le
 * vote est dans le détail, qu'on déplie en touchant le titre. Les cases à cocher n'apparaissent qu'en mode sélection (`selecting`) ; au téléphone, les boutons de la ligne
 * s'effacent alors (la barre de sélection les remplace). La page
 * n'a qu'un lecteur.
 */
@Component({
  selector: 'app-candidate-list',
  imports: [NgTemplateOutlet, TranslatePipe, ButtonComponent, CandidateIndicatorsComponent, CandidateFiguresComponent, CandidateArtistTracksComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="flex flex-col" data-testid="candidates-list">
      @for (c of candidates(); track c.id) {
        <li class="flex flex-col py-2 lg:px-2" data-testid="candidate" [attr.data-active]="c.id === activeId() ? 'true' : null" style="border-top:1px solid var(--border-subtle)">
          <div class="flex items-center gap-2 lg:gap-3">
            @if (selecting()) {
              <label class="shrink-0 min-h-11 min-w-9 inline-flex items-center justify-center cursor-pointer">
                <input type="checkbox" class="w-5 h-5 cursor-pointer disabled:opacity-30" [disabled]="(!addable(c) && !c.inVote && !dismissedView()) || isPressed(c)"
                  [checked]="selectedIds().includes(c.id)" (change)="selectionToggle.emit(c.id)" [attr.aria-label]="label(c)" data-testid="candidate-check" />
              </label>
            }
            <button type="button" (click)="listen.emit(c)" [disabled]="c.status !== 'ready' || c.preview === 'missing' || isPressed(c)"
              class="min-h-11 min-w-11 inline-flex items-center justify-center rounded-full shrink-0 disabled:opacity-30"
              style="color:var(--color-accent-2);border:1px solid rgb(var(--rgb-accent-2) / 0.4)"
              [title]="(c.id === activeId() && playing() ? 'admin.candidates.pauseTitle' : 'admin.pool.listenTitle') | translate"
              [attr.aria-label]="(c.id === activeId() && playing() ? 'admin.candidates.pauseTitle' : 'admin.pool.listenTitle') | translate"
              data-testid="candidate-listen">{{ c.id === activeId() && loading() ? '…' : c.id === activeId() && playing() ? '❚❚' : '▶' }}</button>
            @if (toggles(c)) {
              <button type="button" class="flex-1 min-w-0 min-h-11 flex flex-col justify-center text-left cursor-pointer lg:grid lg:grid-cols-[minmax(0,1fr)_12rem_9rem] lg:items-center lg:gap-x-3"
                [class.lg:pointer-events-none]="!hasDetail(c)" [attr.aria-expanded]="isOpen(c.id)" (click)="toggleOpen(c.id)" data-testid="candidate-title-toggle">
                <ng-container [ngTemplateOutlet]="titleBlock" [ngTemplateOutletContext]="{ c }" />
              </button>
            } @else {
              <span class="flex-1 min-w-0 flex flex-col justify-center lg:grid lg:grid-cols-[minmax(0,1fr)_12rem_9rem] lg:items-center lg:gap-x-3">
                <ng-container [ngTemplateOutlet]="titleBlock" [ngTemplateOutletContext]="{ c }" />
              </span>
            }
            <span class="shrink-0 flex gap-1.5 lg:gap-2" [class.max-lg:hidden]="selecting()" data-testid="candidate-actions" [attr.aria-busy]="isPressed(c) ? 'true' : null">
              @if (dismissedView()) {
                <button type="button" appButton variant="neutral" size="sm" class="shrink-0 w-11" style="min-height:2.75rem;min-width:0;padding:0" [disabled]="busy()" (click)="press(c.id, 'restore')"
                  [title]="(isPressed(c, 'restore') ? 'admin.candidates.working' : 'admin.candidates.restoreOne') | translate" [attr.aria-label]="(isPressed(c, 'restore') ? 'admin.candidates.working' : 'admin.candidates.restoreOne') | translate" data-testid="candidate-restore">
                  <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 7L4 12l5 5M4 12h11a5 5 0 0 1 0 10" /></svg>
                </button>
              } @else {
                <span class="hidden lg:contents">
                  @if (c.inVote) {
                    <button type="button" appButton variant="neutral" size="sm" class="shrink-0 w-11" style="min-height:2.75rem;min-width:0;padding:0" [disabled]="busy()" (click)="press(c.id, 'withdraw')"
                  [title]="(isPressed(c, 'withdraw') ? 'admin.candidates.working' : 'admin.candidates.withdrawOne') | translate" [attr.aria-label]="(isPressed(c, 'withdraw') ? 'admin.candidates.working' : 'admin.candidates.withdrawOne') | translate" data-testid="candidate-withdraw">
                  <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 7L4 12l5 5M4 12h11a5 5 0 0 1 0 10" /></svg>
                </button>
                  } @else {
                    <button type="button" appButton variant="neutral" size="sm" class="shrink-0 w-11" style="min-height:2.75rem;min-width:0;padding:0" [disabled]="busy() || !votable(c)" (click)="press(c.id, 'vote')"
                  [title]="(isPressed(c, 'vote') ? 'admin.candidates.working' : 'admin.candidates.voteOne') | translate" [attr.aria-label]="(isPressed(c, 'vote') ? 'admin.candidates.working' : 'admin.candidates.voteOne') | translate" data-testid="candidate-vote">
                  <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 14h18v6H3zM7 14V10M17 14V10M9 4h6v6H9zM10.5 7l1.2 1.2L14 5.8" /></svg>
                </button>
                  }
                </span>
                <button type="button" appButton variant="neutral" size="sm" class="shrink-0 w-11" style="min-height:2.75rem;min-width:0;padding:0" [disabled]="busy()" (click)="press(c.id, 'dismiss')"
                  [title]="(isPressed(c, 'dismiss') ? 'admin.candidates.working' : 'admin.candidates.dismiss') | translate" [attr.aria-label]="(isPressed(c, 'dismiss') ? 'admin.candidates.working' : 'admin.candidates.dismiss') | translate" data-testid="candidate-dismiss">
                  <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                </button>
                <button type="button" appButton variant="accent" size="sm" class="shrink-0 w-11" style="min-height:2.75rem;min-width:0;padding:0" [disabled]="busy() || !addable(c)" (click)="press(c.id, 'add')"
                  [title]="(isPressed(c, 'add') ? 'admin.candidates.working' : 'admin.candidates.addOne') | translate" [attr.aria-label]="(isPressed(c, 'add') ? 'admin.candidates.working' : 'admin.candidates.addOne') | translate" data-testid="candidate-add">
                  <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                </button>
              }
            </span>
            <button type="button" class="hidden lg:inline-flex shrink-0 w-6 min-h-11 items-center justify-center text-(--text-muted) cursor-pointer disabled:invisible" tabindex="-1" aria-hidden="true"
              [disabled]="!toggles(c) || !hasDetail(c)" (click)="toggleOpen(c.id)">{{ isOpen(c.id) ? '▴' : '▾' }}</button>
          </div>
          @if (compare(c) && !selecting()) {
            <button type="button" class="lg:hidden mt-2 w-full min-h-11 px-3.5 flex items-center justify-between gap-2 text-left text-sm rounded-(--radius-button) cursor-pointer" data-testid="candidate-compare"
              style="background:var(--bg-surface)" [style.border]="'1px solid ' + (c.similar ? 'var(--color-warn)' : 'var(--border-neutral)')" (click)="compareRequested.emit(c.id)">
              <span class="min-w-0 truncate" [style.color]="c.similar ? 'var(--color-warn)' : 'var(--text-light)'">
                <span aria-hidden="true">{{ c.similar ? '⚠' : '♪' }}</span> {{ artistKey(c) | translate: artistParams(c) }}
              </span>
              <span class="shrink-0 text-(--text-hi)">{{ (c.similar ? 'admin.candidates.artist.compare' : 'admin.candidates.artist.see') | translate }} ›</span>
            </button>
          }
          @if (isOpen(c.id) && toggles(c)) {
            <div class="flex flex-col gap-2 pt-2 lg:pl-14">
              <app-candidate-indicators [candidate]="c" [video]="videos().get(c.id) ?? null" [videosConfigured]="videosConfigured()" [videosLoading]="videosLoading()" [videosUnavailable]="videosUnavailable()"
                [videoFlow]="videoFlows().get(c.id) ?? null"
                (watchVideo)="watchVideo.emit(c.id)" (videoPreviewRequested)="videoPreviewRequested.emit({ id: c.id, value: $event })" (videoSaveRequested)="videoSaveRequested.emit({ id: c.id, value: $event })"
                (videoRemoveRequested)="videoRemoveRequested.emit(c.id)" (videoFlowReset)="videoFlowReset.emit(c.id)" />
              @if (compare(c)) {
                <div class="hidden lg:block" data-testid="candidate-artist-tile">
                  <app-candidate-artist-tracks [candidate]="c" [state]="artistTracks().get(c.id) ?? null" [activeKey]="activeKey()" [playing]="playing()"
                    [failedKey]="failedKey()" (listen)="listenArtistTrack.emit($event)" (retry)="artistTracksRequested.emit(c.id)" />
                </div>
              }
              @if (voteAction(c)) {
                <span class="lg:hidden" data-testid="candidate-detail-vote">
                  <button type="button" appButton variant="neutral" size="sm" class="w-full" style="min-height:2.75rem" [disabled]="busy()" (click)="press(c.id, c.inVote ? 'withdraw' : 'vote')">
                    {{ (isPressed(c, c.inVote ? 'withdraw' : 'vote') ? 'admin.candidates.working' : c.inVote ? 'admin.candidates.withdrawOne' : 'admin.candidates.voteOne') | translate }}
                  </button>
                </span>
              }
            </div>
          }
        </li>
      }
    </ul>
    <ng-template #titleBlock let-c="c">
      <span class="min-w-0 flex flex-col lg:col-start-1 lg:row-start-1">
        @if (c.status === 'ready') {
          <span class="text-sm line-clamp-2 lg:line-clamp-1 text-(--text-hi)">{{ c.title }}</span>
          <span class="truncate text-xs text-(--text-muted)">{{ c.artist }}@if (c.releaseYear !== null) { · <span data-testid="candidate-year-line">{{ c.releaseYear }}</span>}</span>
          @if (compare(c)) {
            <span class="hidden lg:block truncate text-xs" data-testid="candidate-artist-note" [style.color]="c.similar ? 'var(--color-warn)' : 'var(--text-light)'">
              <span aria-hidden="true">{{ c.similar ? '⚠' : '♪' }}</span> {{ artistKey(c) | translate: artistParams(c) }}@if (!c.similar) { ›}
            </span>
          }
        } @else {
          <span class="truncate text-sm text-(--text-muted)">{{ c.deezerTrackId }}</span>
        }
      </span>
      @if (c.status === 'ready' && !isOpen(c.id)) {
        <app-candidate-figures [candidate]="c" [video]="videos().get(c.id) ?? null" [videosConfigured]="videosConfigured()" [videosLoading]="videosLoading()" [videosUnavailable]="videosUnavailable()" />
      }
      <span class="min-w-0 flex flex-col empty:hidden lg:col-start-1 lg:row-start-2">
        @if (tags(c).length > 0) {
          <span class="flex items-center gap-1 text-xs" style="color:var(--color-warn)" data-testid="candidate-recording-tags">
            <img src="logos/musicbrainz-icon.svg" alt="" aria-hidden="true" class="h-3.5 w-auto" />
            <span class="sr-only">{{ 'admin.candidates.dataSource.musicbrainz' | translate }}</span>
            @for (tag of tags(c); track tag; let last = $last) {<span>{{ 'admin.candidates.recording.' + tag | translate }}</span>@if (!last) {<span aria-hidden="true">·</span>}}
          </span>
        }
        @if (note(c); as key) {
          <span class="text-xs" [style.color]="warning(c) ? 'var(--text-error)' : 'var(--text-muted)'" data-testid="candidate-note">{{ key | translate }}</span>
        }
        @if (c.source === 'contributor' || c.inVote) {
          <span class="text-xs text-(--color-sky)" data-testid="candidate-source">
            @if (c.source === 'contributor') {<span>{{ originKey(c) | translate: { pseudo: c.proposedBy } }}</span>}
            @if (c.inVote) {
              @if (c.source === 'contributor') {<span aria-hidden="true"> · </span>}
              <span data-testid="candidate-vote-short">{{ (voted(c) ? 'admin.candidates.voteShort' : 'admin.candidates.inVote') | translate: { yes: c.votes.yes, no: c.votes.no, unknown: c.votes.unknown } }}</span>
            }
          </span>
        }
      </span>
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
  /** Le mode sélection : les cases à cocher sont montrées. */
  readonly selecting = input(false);
  /** Une action est en cours d'envoi : les boutons attendent. */
  readonly busy = input(false);
  /** Les détails des vidéos YouTube, par candidat. */
  readonly videos = input<ReadonlyMap<number, VideoDetail>>(new Map());
  /** YouTube est branché : sinon la ligne n'a rien de YouTube. */
  readonly videosConfigured = input(false);
  /** Les détails ne sont pas disponibles pour l'instant (YouTube ne répond pas) : les vues attendent en barre grise. */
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
  /** Les morceaux à comparer, par candidat (la tuile du détail, sur PC). */
  readonly artistTracks = input<ReadonlyMap<number, ArtistTracksState>>(new Map());
  /** La clé du lecteur et celle d'un extrait illisible, pour la tuile. */
  readonly activeKey = input<string | null>(null);
  readonly failedKey = input<string | null>(null);
  readonly artistTracksRequested = output<number>();
  readonly listenArtistTrack = output<ArtistTrack>();
  /** « Comparer » du bandeau (au téléphone). */
  readonly compareRequested = output<number>();
  /** Une ligne se replie : son écoute de la liste de l'artiste s'arrête. */
  readonly rowClosed = output<number>();
  readonly add = output<number>();
  readonly dismiss = output<number>();
  readonly restore = output<number>();
  readonly vote = output<number>();
  readonly withdraw = output<number>();

  protected addable = isAddable;
  protected compare = hasArtistCompare;

  protected artistKey(candidate: Candidate): string {
    if (!candidate.similar) return 'admin.candidates.artist.inPool';
    return candidate.similar.inSas ? 'admin.candidates.artist.similarInSas' : 'admin.candidates.artist.similar';
  }

  protected artistParams(candidate: Candidate): Record<string, string | number> {
    return candidate.similar ? { title: candidate.similar.title } : { count: candidate.artistPoolTrackCount };
  }
  protected tags = recordingTags;
  protected votable = isVotable;

  /** Les cartes dont la détail est déplié (plusieurs peuvent l'être : chacune garde la sienne). */
  private readonly opened = signal<ReadonlySet<number>>(new Set());

  /** Le titre déplie la ligne : quand une source a un détail à montrer, ou pour voter (au téléphone, le vote est dans le détail). */
  protected toggles(candidate: Candidate): boolean {
    if (candidate.status !== 'ready') return false;
    return this.hasDetail(candidate) || this.voteAction(candidate);
  }

  /** Une source a un détail à montrer (sur PC, où le vote est sur la ligne, c'est la seule raison de la déplier). */
  protected hasDetail(candidate: Candidate): boolean {
    return hasIndicatorDetail(candidate, this.videosConfigured()) || hasArtistCompare(candidate);
  }

  protected voteAction(candidate: Candidate): boolean {
    return hasVoteAction(candidate, this.dismissedView());
  }

  /** Au moins une voix : la ligne dit le décompte, sinon seulement « Au vote ». */
  protected voted(candidate: Candidate): boolean {
    return voteTotal(candidate.votes) > 0;
  }

  protected isOpen(id: number): boolean {
    return this.opened().has(id);
  }

  protected toggleOpen(id: number): void {
    const next = new Set(this.opened());
    if (next.delete(id)) {
      this.videoFlowReset.emit(id);
      this.rowClosed.emit(id);
    } else {
      next.add(id);
      const candidate = this.candidates().find(c => c.id === id);
      if (candidate && hasArtistCompare(candidate)) this.artistTracksRequested.emit(id);
    }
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

  /** La clé de l'origine d'un morceau de contributeur : « Proposé par … », ou sans le nom (compte effacé). */
  protected originKey(candidate: Candidate): string {
    return candidate.proposedBy ? 'admin.candidates.origin.contributorBy' : 'admin.candidates.origin.contributor';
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
