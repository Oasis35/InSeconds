import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PlaylistRowState } from '../playlist-row/playlist-row.component';
import { PlaylistCoverComponent } from '../playlist-cover/playlist-cover.component';

let nextId = 0;

/**
 * Une playlist de la bande de l'accueil : la pochette en rond (l'initiale sur fond neutre quand elle manque ou ne se charge pas), le rond ▶ en contour ambre sur son bord et le
 * titre sur une ligne dessous. Toute la carte lance un nouveau tirage ; l'écran décide de ce que cela fait. Sous le titre, une ligne seulement quand il y a quelque chose à dire
 * (lecture en cours, playlist introuvable et grisée, source qui ne répond pas et qui se relance : ↻) ; les nouveaux titres en pastille « +3 ».
 */
@Component({
  selector: 'app-playlist-cover-card',
  imports: [TranslatePipe, PlaylistCoverComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block w-[72px] shrink-0 snap-start' },
  template: `
    <button type="button" class="block w-full text-center disabled:opacity-60 touch-manipulation" [disabled]="state() === 'loading' || state() === 'gone'"
            [attr.aria-label]="'playlists.mine.play' | translate: { title: title() }" [attr.aria-describedby]="describedBy()" data-testid="cover-play" (click)="played.emit()">
      <span class="relative block size-[72px]">
        <span class="relative block size-full overflow-hidden rounded-full bg-(--bg-surface-2) [&_img]:rounded-full">
          <span class="absolute inset-0 flex items-center justify-center font-(--font-display) text-2xl text-(--text-muted)" aria-hidden="true">{{ initial() }}</span>
          @if (coverUrl()) {
            <app-playlist-cover class="absolute inset-0" [url]="coverUrl()" [size]="72" />
          }
        </span>
        @if (state() === 'ready' && fresh(); as count) {
          <span class="absolute -left-1 -top-1 rounded-full border border-(--text-hi) bg-(--bg-page) px-1.5 text-xs leading-5 text-(--text-hi)"
                [attr.title]="'playlists.tile.fresh' | translate: { count: count }" data-testid="cover-fresh"><span aria-hidden="true">+{{ count }}</span><span class="sr-only" [id]="freshId">{{ 'playlists.tile.fresh' | translate: { count: count } }}</span></span>
        }
        @if (state() !== 'gone') {
          <span class="absolute -bottom-0.5 -right-0.5 flex size-7 items-center justify-center rounded-full border border-(--color-accent-3) bg-(--bg-page) text-(--color-accent-3)" aria-hidden="true">
            @if (state() === 'down') {
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v5h-5"/></svg>
            } @else {
              <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>
            }
          </span>
        }
      </span>
      <span class="mt-1.5 block truncate text-[13px] font-bold leading-tight text-(--text-hi)" [attr.title]="title()" data-testid="cover-title">{{ title() }}</span>
      @if (state() !== 'ready') {
        <span class="mt-0.5 block text-xs leading-tight" [class]="state() === 'gone' ? 'text-(--text-error)' : 'text-(--text-muted)'" data-testid="cover-meta" [id]="metaId">
          {{ ('playlists.mine.' + state()) | translate }}
        </span>
      }
    </button>
  `,
})
export class PlaylistCoverCardComponent {
  private readonly uid = nextId++;
  protected readonly freshId = `cover-fresh-${this.uid}`;
  protected readonly metaId = `cover-meta-${this.uid}`;
  readonly title = input.required<string>();
  readonly coverUrl = input<string | null>(null);
  readonly state = input<PlaylistRowState>('ready');
  /** Les titres arrivés depuis le dernier tirage (`null` : aucun). */
  readonly fresh = input<number | null>(null);
  readonly played = output<void>();

  /** Le nom du bouton dit quoi jouer ; les nouveaux titres et l'état le complètent pour un lecteur d'écran. */
  protected readonly describedBy = computed(() => {
    if (this.state() !== 'ready') return this.metaId;
    return this.fresh() ? this.freshId : null;
  });
  protected readonly initial = computed(() => Array.from(this.title().trim())[0]?.toUpperCase() ?? '♪');
}
