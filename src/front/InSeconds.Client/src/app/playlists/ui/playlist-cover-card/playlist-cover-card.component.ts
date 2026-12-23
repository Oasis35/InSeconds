import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PlaylistKind } from '../../domain/my-playlists';
import { PlaylistRowState } from '../playlist-row/playlist-row.component';
import { PlaylistCoverComponent } from '../playlist-cover/playlist-cover.component';

/**
 * Une playlist de la bande de l'accueil : la pochette en grand (l'initiale sur fond neutre quand elle manque ou ne se charge pas), le rond ▶ en contour ambre dessus,
 * le titre et le nombre de titres dessous. Toute la carte lance un nouveau tirage ; l'écran décide de ce que cela fait. Une playlist introuvable est grisée, une source
 * qui ne répond pas se relance (↻).
 */
@Component({
  selector: 'app-playlist-cover-card',
  imports: [TranslatePipe, PlaylistCoverComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block w-32 shrink-0 snap-start' },
  template: `
    <button type="button" class="block w-full text-left disabled:opacity-60" [disabled]="state() === 'loading' || state() === 'gone'"
            [attr.aria-label]="'playlists.mine.play' | translate: { title: title() }" data-testid="cover-play" (click)="played.emit()">
      <span class="relative block size-32 overflow-hidden rounded-(--radius-card) border border-(--border-strong) bg-(--bg-surface-2)">
        <span class="absolute inset-0 flex items-center justify-center font-(--font-display) text-5xl text-(--text-muted)" aria-hidden="true">{{ initial() }}</span>
        @if (coverUrl()) {
          <app-playlist-cover class="absolute inset-0" [url]="coverUrl()" [size]="128" />
        }
        @if (state() === 'ready' && fresh(); as count) {
          <span class="absolute left-2 top-2 rounded-full border border-(--text-hi) bg-(--bg-page)/80 px-2 py-0.5 text-xs text-(--text-hi)" data-testid="cover-fresh">
            {{ 'playlists.tile.fresh' | translate: { count: count } }}
          </span>
        }
        @if (state() !== 'gone') {
          <span class="absolute bottom-2 right-2 flex size-10 items-center justify-center rounded-full border-[1.5px] border-(--color-accent-3) bg-(--bg-page)/80 text-(--color-accent-3)" aria-hidden="true">
            @if (state() === 'down') {
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v5h-5"/></svg>
            } @else {
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>
            }
          </span>
        }
      </span>
      <span class="mt-2 line-clamp-2 break-words text-sm font-semibold leading-tight text-(--text-hi)" data-testid="cover-title">{{ title() }}</span>
      <span class="mt-0.5 block text-xs" [class]="state() === 'gone' ? 'text-(--text-error)' : 'text-(--text-muted)'" data-testid="cover-meta">
        @switch (state()) {
          @case ('loading') { {{ 'playlists.mine.loading' | translate }} }
          @case ('gone') { {{ 'playlists.mine.gone' | translate }} }
          @case ('down') { {{ 'playlists.mine.down' | translate }} }
          @default {
            @if (total() !== null) { {{ 'playlists.mine.count' | translate: { count: total() } }} } @else { {{ ('playlists.mine.kind.' + kind()) | translate }} }
          }
        }
      </span>
    </button>
  `,
})
export class PlaylistCoverCardComponent {
  readonly title = input.required<string>();
  readonly coverUrl = input<string | null>(null);
  readonly kind = input<PlaylistKind>('deezer');
  readonly state = input<PlaylistRowState>('ready');
  /** Les titres que la playlist annonce (`null` : inconnu, on dit son origine). */
  readonly announced = input<number | null>(null);
  /** Les titres arrivés depuis le dernier tirage (`null` : aucun). */
  readonly fresh = input<number | null>(null);
  /** La langue pour écrire le nombre de titres (« 1 500 » / « 1,500 »). */
  readonly locale = input('fr-FR');
  readonly played = output<void>();

  protected readonly total = computed(() => {
    const announced = this.announced();
    return announced === null ? null : new Intl.NumberFormat(this.locale()).format(announced);
  });
  protected readonly initial = computed(() => Array.from(this.title().trim())[0]?.toUpperCase() ?? '♪');
}
