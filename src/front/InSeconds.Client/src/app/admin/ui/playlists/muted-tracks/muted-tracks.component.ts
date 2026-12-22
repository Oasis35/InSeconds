import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../../ui/button/button.component';
import { AdminMutedTrack } from '../../../domain/admin-playlist';
import { MutedExport, filterMuted, koTracks } from '../../../domain/muted-tracks';

/** PC : les lignes d'une page. */
const PAGE_SIZE = 10;
/** Téléphone : les lignes montrées d'abord, puis ajoutées au plus à chaque « Voir N de plus ». */
const STEP = 20;

/**
 * Tous les titres muets d'une playlist : recherche, export CSV (la page l'écrit, avec **tous** les muets, pas seulement ceux de la recherche) et la liste,
 * paginée par 10 sur PC, allongée de 20 en 20 sur téléphone.
 */
@Component({
  selector: 'app-muted-tracks',
  imports: [TranslatePipe, ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-3' },
  template: `
    @if (tracks(); as all) {
      @if (all.length === 0) {
        <p class="text-sm" style="color:var(--text-muted)" data-testid="detail-silent-none">{{ 'admin.playlists.detail.muted.none' | translate }}</p>
      } @else {
        <div class="flex flex-wrap gap-2">
          <input type="search" class="app-input min-w-40 flex-1 px-3 py-2 rounded-lg text-sm" data-testid="muted-search" [value]="query()" (input)="query.set($any($event.target).value)"
            [attr.aria-label]="'admin.playlists.detail.muted.search' | translate" [placeholder]="'admin.playlists.detail.muted.search' | translate" />
          <button type="button" appButton variant="neutral" size="sm" class="min-h-11!" data-testid="muted-export" (click)="exportRequested.emit('muted')">{{ 'admin.playlists.detail.muted.export' | translate }}</button>
          @if (ko().length) {
            <button type="button" appButton variant="neutral" size="sm" class="min-h-11!" data-testid="muted-export-ko" (click)="exportRequested.emit('ko')">{{ 'admin.playlists.detail.muted.exportKo' | translate: { count: ko().length } }}</button>
          }
        </div>
        @if (filtered().length === 0) {
          <p class="text-sm" role="status" style="color:var(--text-muted)" data-testid="muted-no-match">{{ 'admin.playlists.detail.muted.noMatch' | translate }}</p>
        }
        <ul class="flex flex-col" data-testid="detail-silent">
          @for (track of visible(); track $index) {
            <li class="py-2 text-sm" style="border-top:1px solid var(--border-subtle)">
              <span class="block truncate" style="color:var(--text-hi)" [title]="track.title">{{ track.title }}</span>
              <span class="block truncate text-xs" style="color:var(--text-muted)" [title]="track.artist">{{ track.artist }}</span>
              @if (track.reason) { <span class="block text-xs" style="color:var(--text-faint)" data-testid="muted-reason">{{ 'admin.playlists.detail.muted.reason.' + track.reason | translate }}</span> }
            </li>
          }
        </ul>
        @if (wide()) {
          @if (pageCount() > 1) {
            <nav class="flex items-center justify-between gap-2" [attr.aria-label]="'admin.playlists.detail.muted.pagination' | translate" data-testid="muted-pager">
              <button type="button" appButton variant="neutral" size="sm" class="min-h-11!" [disabled]="currentPage() === 0" (click)="page.set(currentPage() - 1)" data-testid="muted-previous">
                ← {{ 'admin.playlists.detail.muted.previous' | translate }}
              </button>
              <span class="text-xs tabular-nums" role="status" style="color:var(--text-muted)" data-testid="muted-range">{{ 'admin.playlists.detail.muted.range' | translate: range() }}</span>
              <button type="button" appButton variant="neutral" size="sm" class="min-h-11!" [disabled]="currentPage() >= pageCount() - 1" (click)="page.set(currentPage() + 1)" data-testid="muted-next">
                {{ 'admin.playlists.detail.muted.next' | translate }} →
              </button>
            </nav>
          }
        } @else if (visible().length < filtered().length) {
          <button type="button" appButton variant="neutral" size="sm" class="min-h-11!" data-testid="muted-more" (click)="shown.set(shown() + nextStep())">{{ 'admin.playlists.detail.muted.more' | translate: { count: nextStep() } }}</button>
        }
      }
    } @else {
      <p class="text-sm" role="status" style="color:var(--text-muted)" data-testid="muted-unavailable">{{ 'admin.playlists.detail.muted.unavailable' | translate }}</p>
    }
  `,
})
export class MutedTracksComponent {
  /** Tous les muets ; `null` quand la liste de la playlist n'est pas en mémoire côté serveur. */
  readonly tracks = input<readonly AdminMutedTrack[] | null>(null);
  /** PC : des pages de 10 ; téléphone : « Voir N de plus ». */
  readonly wide = input(false);
  /** La playlist affichée : en changer remet la recherche et la page au début (une simple relecture les garde). */
  readonly resetKey = input<number | null>(null);
  readonly exportRequested = output<MutedExport>();

  protected readonly query = linkedSignal(() => {
    this.resetKey();
    return '';
  });
  protected readonly page = linkedSignal(() => {
    this.resetKey();
    this.query();
    return 0;
  });
  protected readonly shown = linkedSignal(() => {
    this.resetKey();
    this.query();
    return STEP;
  });

  protected readonly ko = computed(() => koTracks(this.tracks() ?? []));
  protected readonly filtered = computed(() => filterMuted(this.tracks() ?? [], this.query()));
  protected readonly pageCount = computed(() => Math.max(1, Math.ceil(this.filtered().length / PAGE_SIZE)));
  /** La page demandée, ramenée dans la liste : une relecture peut l'avoir raccourcie. */
  protected readonly currentPage = computed(() => Math.min(this.page(), this.pageCount() - 1));
  protected readonly visible = computed(() => {
    if (!this.wide()) return this.filtered().slice(0, this.shown());
    const start = this.currentPage() * PAGE_SIZE;
    return this.filtered().slice(start, start + PAGE_SIZE);
  });
  /** Ce que « Voir N de plus » ajoute : le reste, 20 au plus. */
  protected readonly nextStep = computed(() => Math.min(STEP, this.filtered().length - this.visible().length));
  protected readonly range = computed(() => {
    const start = this.currentPage() * PAGE_SIZE;
    return { from: start + 1, to: start + this.visible().length, total: this.filtered().length };
  });
}
