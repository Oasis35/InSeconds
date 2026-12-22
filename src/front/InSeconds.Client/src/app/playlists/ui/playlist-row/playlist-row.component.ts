import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PlaylistKind } from '../../domain/my-playlists';
import { PlaylistCoverComponent } from '../playlist-cover/playlist-cover.component';

/** Où en est la ligne : prête à jouer, en cours de lecture chez la source, disparue, ou source qui ne répond pas (à réessayer). */
export type PlaylistRowState = 'ready' | 'loading' | 'gone' | 'down';

/**
 * Une playlist de « Tes playlists » : pastille (image ou initiale), titre, une ligne de détail et le rond ▶ qui lance un nouveau tirage. Présentation
 * seulement : l'écran décide de ce que le rond fait. Le ▶ est plein sur la ligne mise en avant, en contour ambre (`outline`) ou neutre sur les autres.
 */
@Component({
  selector: 'app-playlist-row',
  imports: [TranslatePipe, PlaylistCoverComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex items-center gap-3 py-2' },
  template: `
    @if (coverUrl()) {
      <app-playlist-cover [url]="coverUrl()" [size]="44" />
    } @else {
      <span class="flex shrink-0 items-center justify-center rounded-[10px] text-lg font-bold" aria-hidden="true"
            style="width:44px;height:44px;color:var(--text-muted);background:var(--bg-surface-2);border:1px solid var(--border-strong);font-family:var(--font-display)">{{ initial() }}</span>
    }
    <span class="min-w-0 flex-1">
      <span class="line-clamp-2 break-words text-[15px] font-semibold leading-tight" style="color:var(--text-hi)" data-testid="row-title">{{ title() }}</span>
      <span class="block text-xs" [style.color]="state() === 'gone' ? 'var(--text-error)' : 'var(--text-muted)'" data-testid="row-meta">
        @switch (state()) {
          @case ('loading') { {{ 'playlists.mine.loading' | translate }} }
          @case ('gone') { {{ 'playlists.mine.gone' | translate }} }
          @case ('down') { {{ 'playlists.mine.down' | translate }} }
          @default {
            @if (total() !== null) { {{ 'playlists.mine.count' | translate: { count: total() } }} } @else { {{ ('playlists.mine.kind.' + kind()) | translate }} }@if (ago()) { · {{ ago() }} }
          }
        }@if (info() && seen() > 0 && state() !== 'loading') { <button type="button" class="relative ml-1.5 inline-flex size-[18px] items-center justify-center rounded-full align-text-bottom text-[11px] font-bold italic before:absolute before:-inset-3.5" style="font-family:var(--font-display);background:var(--bg-surface-2);border:1px solid var(--border-strong);color:var(--text-muted)" [attr.aria-label]="'playlists.mine.infoHelp' | translate: { title: title() }" data-testid="row-info" (click)="infoAsked.emit()">i</button> }
      </span>
      @if (state() === 'ready' && fresh(); as count) {
        <span class="mt-1.5 inline-flex min-h-7 items-center rounded-full px-2.5 text-xs" style="color:var(--text-hi);border:1px solid var(--text-hi)" data-testid="row-fresh">
          {{ (count === 1 ? 'playlists.mine.fresh.one' : 'playlists.mine.fresh.other') | translate: { count: count } }}
        </span>
      }
    </span>
    @if (editable() && state() === 'ready') {
      <button type="button" class="flex shrink-0 items-center justify-center" style="width:44px;height:44px;color:var(--text-muted)"
              [attr.aria-label]="'playlists.mine.edit' | translate: { title: title() }" data-testid="row-edit" (click)="edited.emit()">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>
      </button>
    }
    <button type="button" class="flex shrink-0 items-center justify-center rounded-full disabled:opacity-40" style="width:48px;height:48px"
            [style.background]="accent() && state() === 'ready' ? 'var(--color-accent-3)' : 'transparent'"
            [style.color]="accent() && state() === 'ready' ? 'var(--text-on-orange)' : outline() && state() === 'ready' ? 'var(--color-accent-3)' : 'var(--text-light)'"
            [style.border]="accent() && state() === 'ready' ? '1px solid var(--color-accent-3)' : outline() && state() === 'ready' ? '1.5px solid var(--color-accent-3)' : '1px solid var(--border-neutral)'"
            [disabled]="state() === 'loading' || state() === 'gone'" [attr.aria-label]="'playlists.mine.play' | translate: { title: title() }"
            data-testid="row-play" (click)="played.emit()">
      @if (state() === 'down') {
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v5h-5"/></svg>
      } @else {
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>
      }
    </button>
  `,
})
export class PlaylistRowComponent {
  readonly title = input.required<string>();
  readonly coverUrl = input<string | null>(null);
  readonly kind = input<PlaylistKind>('deezer');
  /** L'ancienneté de la dernière activité, déjà dite (« il y a 3 jours »). */
  readonly ago = input('');
  readonly state = input<PlaylistRowState>('ready');
  /** Le ▶ orange plein : la playlist mise en avant. */
  readonly accent = input(false);
  /** Le ▶ en contour ambre (une action du joueur qui n'est pas la tuile du moment) ; sans effet si `accent`. */
  readonly outline = input(false);
  /** Les titres que la playlist annonce (`null` : inconnu, rien n'est dit). */
  readonly announced = input<number | null>(null);
  /** Les morceaux que le joueur a déjà tirés sur cette playlist : le « i » les dit. */
  readonly seen = input(0);
  /** Les titres arrivés depuis le dernier tirage (`null` : aucun). */
  readonly fresh = input<number | null>(null);
  /** La langue pour écrire le nombre de titres (« 1 500 » / « 1,500 »). */
  readonly locale = input('fr-FR');
  /** Montrer le « i » (l'écran qui le montre sait aussi l'expliquer) ; aussi sur une playlist introuvable ou qui ne répond pas : c'est de là qu'un problème se signale. */
  readonly info = input(false);
  /** Le crayon : la liste d'une playlist faite à la main se modifie. */
  readonly editable = input(false);
  readonly played = output<void>();
  /** Un appui sur le crayon : l'écran ouvre la modification de la liste. */
  readonly edited = output<void>();
  /** Un appui sur le « i » : l'écran dit où en est le joueur sur cette playlist. */
  readonly infoAsked = output<void>();

  /** Le nombre de titres de la playlist, écrit dans la langue ; `null` tant qu'il n'est pas connu. */
  protected readonly total = computed(() => {
    const announced = this.announced();
    return announced === null ? null : new Intl.NumberFormat(this.locale()).format(announced);
  });

  protected readonly initial = computed(() => Array.from(this.title().trim())[0]?.toUpperCase() ?? '♪');
}