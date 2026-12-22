import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SecondsPipe } from '../../../../ui/format/seconds.pipe';
import { ButtonComponent } from '../../../../ui/button/button.component';
import { AdminSubstitution, deezerTrackUrl, gapSign, isLargeGap } from '../../../domain/admin-substitution';

/** Au-delà, les playlists d'un remplacement se résument en « + N » (un titre très repris : la liste serait plus haute que la ligne). */
const MAX_PLAYLIST_CHIPS = 6;

/** L'état du bouton ▶ du remplaçant. */
export type SubstitutionPlayState = 'idle' | 'loading' | 'playing' | 'failed';

/**
 * Un remplacement dans la revue : à gauche le titre muet d'origine (avec son lien Deezer, seule façon de l'écouter), à droite le remplaçant, avec le
 * bouton rond cyan ▶ qui joue **son** extrait (celui du tableau des Morceaux : un seul clic, aucun panneau). Dessous, pourquoi le moteur l'a accepté et
 * l'écart de durée ; puis les playlists qui l'utilisent (« Utilisé dans », une puce par playlist qui ouvre la revue sur elle) ; puis « C'est bon » et « Refuser » (« Rétablir » pour un refus). Une version proche se lit en jaune, un écart de plus de 10 s aussi.
 * Une seule mise en page qui s'adapte à la largeur de la liste : empilée à l'étroit, côte à côte au large. Que des noms et des durées, ni pochette ni audio.
 */
@Component({
  selector: 'li[appSubstitutionCard]',
  imports: [TranslatePipe, SecondsPipe, ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-testid': 'substitution', class: 'block px-4 py-3', style: 'border-top:1px solid var(--border-subtle)' },
  template: `
    <div class="flex flex-col gap-3 @3xl:grid @3xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] @3xl:items-center @3xl:gap-4">
      <div class="min-w-0" data-testid="substitution-original">
        <p class="text-xs" style="color:var(--text-muted)">{{ 'admin.substitutions.original' | translate }}</p>
        <p class="wrap-anywhere" style="color:var(--text-light)" data-testid="substitution-original-name">{{ substitution().originalArtist }} · {{ substitution().originalTitle }}</p>
        <p class="text-xs">
          <a data-testid="substitution-original-link" [href]="originalUrl()" target="_blank" rel="noopener noreferrer" class="underline inline-flex items-center min-h-11 lg:min-h-8" style="color:var(--text-muted)">
            {{ 'admin.substitutions.openOnDeezer' | translate }}
          </a>
        </p>
      </div>
      <span aria-hidden="true" class="hidden @3xl:block" style="color:var(--text-faint)">→</span>
      <div class="min-w-0 flex items-center gap-3" data-testid="substitution-replacement">
        <button type="button" data-testid="listen-substitution" (click)="listen.emit(substitution())" [attr.aria-busy]="playState() === 'loading'" [attr.data-state]="playState()"
          [attr.aria-label]="listenLabel() | translate"
          class="min-h-11 min-w-11 lg:min-h-8 lg:min-w-8 inline-flex items-center justify-center rounded-(--radius-button) shrink-0 bg-transparent cursor-pointer"
          [style.color]="playState() === 'failed' ? 'var(--color-fail)' : 'var(--color-accent-2)'"
          [style.border]="playState() === 'failed' ? '1px solid var(--color-fail)' : '1px solid rgb(var(--rgb-accent-2) / 0.4)'">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            @switch (playState()) {
              @case ('playing') { <path d="M6 4h4v16H6zM14 4h4v16h-4z" /> }
              @case ('loading') { <circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /> }
              @default { <path d="M7 4l13 8-13 8z" /> }
            }
          </svg>
        </button>
        <div class="min-w-0">
          <p class="text-xs" style="color:var(--text-muted)">{{ 'admin.substitutions.replacement' | translate }}</p>
          <p class="wrap-anywhere" style="color:var(--text-hi)" data-testid="substitution-replacement-name">{{ substitution().replacementArtist }} · {{ substitution().replacementTitle }}</p>
        </div>
      </div>
    </div>

    <div class="flex flex-wrap items-center gap-2 pt-2 text-xs">
      <span data-testid="substitution-kind" class="inline-flex items-center h-6 px-2 rounded-full"
        [style.border]="close() ? '1px solid var(--color-warn)' : '1px solid var(--border-neutral)'" [style.color]="close() ? 'var(--color-warn)' : 'var(--text-muted)'">
        {{ (close() ? 'admin.substitutions.kind.close_version' : 'admin.substitutions.kind.same_isrc') | translate }}
      </span>
      @if (substitution().gapSeconds !== null) {
        <span data-testid="substitution-gap" class="inline-flex items-center h-6 px-2 rounded-full tabular-nums"
          [style.border]="largeGap() ? '1px solid var(--color-warn)' : '1px solid var(--border-neutral)'" [style.color]="largeGap() ? 'var(--color-warn)' : 'var(--text-muted)'">
          {{ 'admin.substitutions.gap' | translate: { gap: sign() + (absGap() | appSeconds) } }}
        </span>
      }
      @for (reason of substitution().reasons; track reason) {
        <span data-testid="substitution-reason" class="inline-flex items-center h-6 px-2 rounded-full" style="border:1px solid var(--border-neutral);color:var(--text-muted)">
          {{ 'admin.substitutions.reason.' + reason | translate }}
        </span>
      }
      @if (substitution().rejected) {
        <span data-testid="substitution-rejected" class="inline-flex items-center h-6 px-2 rounded-full" style="border:1px solid var(--color-fail);color:var(--color-fail)">{{ 'admin.substitutions.rejected' | translate }}</span>
      } @else if (substitution().decision === 'confirmed') {
        <span data-testid="substitution-reviewed" class="inline-flex items-center h-6 px-2 rounded-full" style="border:1px solid var(--color-success);color:var(--color-success)">{{ 'admin.substitutions.reviewed' | translate }}</span>
      } @else if (substitution().decision === 'chosen') {
        <span data-testid="substitution-chosen" class="inline-flex items-center h-6 px-2 rounded-full" style="border:1px solid var(--color-success);color:var(--color-success)">{{ 'admin.substitutions.chosen' | translate }}</span>
      }
    </div>

    @if (substitution().playlists.length > 0) {
      <div class="flex flex-wrap items-center gap-1.5 pt-2 text-xs" data-testid="substitution-playlists">
        <span style="color:var(--text-muted)">{{ 'admin.substitutions.usedIn' | translate }}</span>
        @for (playlist of shownPlaylists(); track playlist.id) {
          <button type="button" data-testid="substitution-playlist" (click)="playlistRequested.emit(playlist.id)" [attr.title]="playlist.title"
            class="inline-flex items-center min-h-11 lg:min-h-8 max-w-full px-2.5 rounded-(--radius-button) cursor-pointer bg-transparent hover:text-(--text-hi)"
            style="border:1px solid var(--border-neutral);color:var(--text-light)"><span class="truncate">{{ playlist.title }}</span></button>
        }
        @if (hiddenPlaylists() > 0) {
          <span data-testid="substitution-playlists-more" class="tabular-nums" style="color:var(--text-muted)">{{ ('admin.substitutions.usedInMore.' + (hiddenPlaylists() === 1 ? 'one' : 'other')) | translate: { count: hiddenPlaylists() } }}</span>
        }
      </div>
    }

    <div class="flex flex-wrap items-center gap-2 pt-2">
      @if (substitution().rejected) {
        <button type="button" appButton variant="neutral" size="sm" class="min-h-11 lg:min-h-8" data-testid="change-substitution" [disabled]="busy()" (click)="changeRequested.emit(substitution())">{{ 'admin.substitutions.change.button' | translate }}</button>
        <button type="button" appButton variant="neutral" size="sm" class="min-h-11 lg:min-h-8" data-testid="restore-substitution" [disabled]="busy()" (click)="restore.emit(substitution())">{{ 'admin.substitutions.restore' | translate }}</button>
      } @else {
        <button type="button" appButton variant="neutral" size="sm" class="min-h-11 lg:min-h-8" data-testid="change-substitution" [disabled]="busy()" (click)="changeRequested.emit(substitution())">{{ 'admin.substitutions.change.button' | translate }}</button>
        @if (substitution().decision === 'unreviewed') {
          <button type="button" appButton variant="secondary" size="sm" class="min-h-11 lg:min-h-8" data-testid="confirm-substitution" [disabled]="busy()" (click)="confirm.emit(substitution())">{{ 'admin.substitutions.confirm' | translate }}</button>
        }
        <button type="button" appButton variant="neutral" size="sm" class="min-h-11 lg:min-h-8" data-testid="reject-substitution" [disabled]="busy()" (click)="reject.emit(substitution())">{{ 'admin.substitutions.reject' | translate }}</button>
      }
    </div>
  `,
})
export class SubstitutionCardComponent {
  readonly substitution = input.required<AdminSubstitution>();
  readonly playState = input<SubstitutionPlayState>('idle');
  /** Une décision est en cours sur une ligne : les boutons attendent. */
  readonly busy = input(false);

  /** Une puce de playlist : la revue se limite à ses titres. */
  readonly playlistRequested = output<number>();
  readonly listen = output<AdminSubstitution>();
  readonly confirm = output<AdminSubstitution>();
  readonly reject = output<AdminSubstitution>();
  readonly restore = output<AdminSubstitution>();
  readonly changeRequested = output<AdminSubstitution>();

  protected readonly close = computed(() => this.substitution().kind === 'close_version');
  protected readonly shownPlaylists = computed(() => this.substitution().playlists.slice(0, MAX_PLAYLIST_CHIPS));
  protected readonly hiddenPlaylists = computed(() => Math.max(0, this.substitution().playlists.length - MAX_PLAYLIST_CHIPS));
  protected readonly sign = computed(() => gapSign(this.substitution().gapSeconds ?? 0));
  protected readonly absGap = computed(() => Math.abs(this.substitution().gapSeconds ?? 0));
  protected readonly largeGap = computed(() => isLargeGap(this.substitution().gapSeconds));
  protected readonly originalUrl = computed(() => deezerTrackUrl(this.substitution().originalDeezerTrackId));
  protected readonly listenLabel = computed(() => {
    const state = this.playState();
    if (state === 'failed') return 'admin.substitutions.listenFailed';
    return state === 'playing' ? 'admin.substitutions.pause' : 'admin.substitutions.listen';
  });
}
