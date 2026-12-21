import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PlaylistKind, shouldFlagSilent } from '../../domain/my-playlists';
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
            @if (seenLabel(); as seen) {
              {{ seen.key | translate: seen.params }}@if (ago()) { · {{ ago() }} }
            } @else {
              {{ ('playlists.mine.kind.' + kind()) | translate }}@if (playableLabel(); as playable) { · {{ playable.key | translate: playable.params }} } @else if (announced() !== null && !truncatedAt()) { · {{ 'playlists.mine.count' | translate: { count: countText() } }} }@if (ago()) { · {{ ago() }} }
            }
          }
        }
      </span>
      @if (state() === 'ready' && percent() !== null) {
        <span class="mt-1 block h-1 w-full overflow-hidden rounded-full" style="background:var(--border-medium)" aria-hidden="true" data-testid="row-bar">
          <span class="block h-full rounded-full" style="background:var(--color-accent-3)" [style.width.%]="percent()"></span>
        </span>
      }
      @if (state() === 'ready' && fresh(); as count) {
        <span class="mt-1.5 inline-flex min-h-7 items-center rounded-full px-2.5 text-xs" style="color:var(--text-hi);border:1px solid var(--text-hi)" data-testid="row-fresh">
          {{ (count === 1 ? 'playlists.mine.fresh.one' : 'playlists.mine.fresh.other') | translate: { count: count } }}
        </span>
      }
      @if (sentSilent() > 0 && state() === 'ready') {
        <button type="button" class="mt-1 mr-1.5 inline-flex min-h-10 items-center rounded-[10px] px-2.5 text-xs font-semibold"
                style="color:var(--color-warn);border:1px solid var(--color-warn);background:transparent"
                [attr.aria-label]="'playlists.mine.sentSilentHelp' | translate: { count: sentSilent() }"
                data-testid="row-sent-silent" (click)="sentSilentExplained.emit()">⚠&#xFE0E; {{ (sentSilent() === 1 ? 'playlists.mine.sentSilentOne' : 'playlists.mine.sentSilentOther') | translate: { count: sentSilent() } }}</button>
      } @else if (silentChip() && flagSilent() && state() === 'ready') {
        <button type="button" class="mt-1 mr-1.5 inline-flex min-h-10 items-center rounded-[10px] px-2.5 text-xs font-semibold"
                style="color:var(--color-warn);border:1px solid var(--color-warn);background:transparent"
                [attr.aria-label]="'playlists.mine.silentHelp' | translate: { count: silentText() }"
                data-testid="row-silent" (click)="silentExplained.emit()">⚠&#xFE0E; {{ 'playlists.mine.silentChip' | translate: { count: silentText() } }}</button>
      }
      @if (truncatedAt() && state() === 'ready') {
        <button type="button" class="mt-1 inline-flex min-h-10 items-center rounded-[10px] px-2.5 text-xs font-semibold"
                style="color:var(--color-warn);border:1px solid var(--color-warn);background:transparent"
                [attr.aria-label]="'playlists.mine.cappedHelp' | translate: { count: countText(), limit: truncatedAt() }"
                data-testid="row-capped" (click)="explained.emit()">⚠&#xFE0E; {{ 'playlists.mine.count' | translate: { count: countText() } }}</button>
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
  /** Le plafond de lecture quand la playlist le dépasse : la pastille ⚠ remplace alors le nombre dans la ligne de détail. */
  readonly truncatedAt = input<number | null>(null);
  /** Les morceaux que le joueur a déjà tirés sur cette playlist, et ceux qu'elle avait à son dernier tirage : de quoi dire « 45 / 87 vus » (rien sans l'un des deux). */
  readonly seen = input(0);
  readonly playable = input<number | null>(null);
  /** Les titres arrivés depuis le dernier tirage (`null` : aucun). */
  readonly fresh = input<number | null>(null);
  /** La langue pour écrire le nombre de titres (« 1 500 » / « 1,500 »). */
  readonly locale = input('fr-FR');
  /** Les titres jouables que la playlist a aujourd'hui (`null` : pas encore lue) et ceux sans extrait : de quoi dire « 24 jouables sur 30 » et signaler les muets. */
  readonly currentPlayable = input<number | null>(null);
  readonly silent = input<number | null>(null);
  /** Montrer la pastille ambre des titres sans extrait (l'écran qui la montre sait aussi l'expliquer). */
  readonly silentChip = input(false);
  /** Les titres du dernier défi envoyé qui n'ont plus d'extrait : la pastille ambre « sautés chez tes amis » remplace alors celle des titres muets de la playlist. */
  readonly sentSilent = input(0);
  /** Le crayon : la liste d'une playlist faite à la main se modifie. */
  readonly editable = input(false);
  readonly played = output<void>();
  /** Un appui sur le crayon : l'écran ouvre la modification de la liste. */
  readonly edited = output<void>();
  /** Un appui sur la pastille des titres sautés : l'écran propose un nouveau tirage (ou de modifier la liste). */
  readonly sentSilentExplained = output<void>();
  /** Un appui sur la pastille ambre : l'écran explique que ces titres ne sont jamais tirés. */
  readonly silentExplained = output<void>();
  /** Un appui sur la pastille ⚠ : l'écran explique pourquoi seuls les premiers titres sont lus. */
  readonly explained = output<void>();

  protected readonly countText = computed(() => new Intl.NumberFormat(this.locale()).format(this.announced() ?? 0));
  protected readonly silentText = computed(() => new Intl.NumberFormat(this.locale()).format(this.silent() ?? 0));
  protected readonly flagSilent = computed(() => shouldFlagSilent(this.silent(), this.announced()));

  /** « 24 jouables sur 30 » pour toute origine dès que le serveur a compté ; `null` sinon (le nombre de titres d'avant). */
  protected readonly playableLabel = computed(() => {
    const playable = this.currentPlayable();
    const total = this.announced();
    if (playable === null || total === null || this.truncatedAt()) return null;
    const format = new Intl.NumberFormat(this.locale());
    return { key: 'playlists.mine.playable', params: { playable: format.format(playable), total: format.format(Math.max(total, playable)) } };
  });

  /** La part vue, de 0 à 100 ; `null` sans progression à dire (aucun morceau vu, ou taille inconnue). */
  protected readonly percent = computed(() => {
    const total = this.currentPlayable() ?? this.playable();
    return total && total > 0 && this.seen() > 0 ? Math.min(100, Math.round((this.seen() / total) * 100)) : null;
  });

  /** La ligne « 45 / 87 vus » (ou « Tout vu »), à traduire par le gabarit : `null` sans progression à dire. */
  protected readonly seenLabel = computed(() => {
    const total = this.currentPlayable() ?? this.playable();
    if (!total || total <= 0 || this.seen() <= 0) return null;
    const seen = Math.min(this.seen(), total);
    const format = new Intl.NumberFormat(this.locale());
    return seen >= total
      ? { key: 'playlists.mine.allSeen', params: {} }
      : { key: 'playlists.mine.seen', params: { seen: format.format(seen), total: format.format(total) } };
  });

  protected readonly initial = computed(() => Array.from(this.title().trim())[0]?.toUpperCase() ?? '♪');
}
