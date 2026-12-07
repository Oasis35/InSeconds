import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PoolSort, SortColumn } from '../../../domain/pool-filters';
import { rateColor } from '../../../domain/challenge';
import { ForceBlock } from '../../../domain/forced-tracks';
import { ModeUsage, PoolTrack, answerCount, anyFoundRate, isSmallSample, missingDays, trackLabel, usageOf } from '../../../domain/pool-track';
import { POOL_VIEW, modeView } from '../../../domain/pool-views';
import { PoolStatusComponent } from '../pool-status/pool-status.component';
import { PoolRowActionsComponent } from '../pool-row-actions/pool-row-actions.component';
import { PoolTrackCardComponent } from '../pool-track-card/pool-track-card.component';
import { AdminEmptyStateComponent } from '../../load-state/admin-empty-state.component';

interface Column {
  readonly column: SortColumn;
  readonly labelKey: string;
  readonly widthClass?: string;
}

/** Le pool général : le morceau, son genre, son extrait, son statut et les modes qui l'ont joué (pastilles). */
const POOL_COLUMNS: readonly Column[] = [
  { column: 'artist', labelKey: 'admin.pool.colArtist' },
  { column: 'title', labelKey: 'admin.pool.colTitle' },
  { column: 'genre', labelKey: 'admin.pool.colGenre' },
  { column: 'preview', labelKey: 'admin.pool.colPreview', widthClass: 'w-28' },
  { column: 'status', labelKey: 'admin.pool.colStatus', widthClass: 'w-24' },
  { column: 'usage', labelKey: 'admin.pool.colUsage' },
  { column: 'found', labelKey: 'admin.pool.colFound', widthClass: 'w-32' },
];

/** La vue d'un mode : le morceau et ce que ce mode en a fait (dernier jour, déblocage, apparitions), sans extrait ni statut. */
const MODE_COLUMNS: readonly Column[] = [
  { column: 'artist', labelKey: 'admin.pool.colArtist' },
  { column: 'title', labelKey: 'admin.pool.colTitle' },
  { column: 'lastUsedDate', labelKey: 'admin.pool.colLastUsed', widthClass: 'w-28' },
  { column: 'unlockDate', labelKey: 'admin.pool.colUnlockDate', widthClass: 'w-28' },
  { column: 'usageCount', labelKey: 'admin.pool.colUsageCount', widthClass: 'w-20' },
  { column: 'found', labelKey: 'admin.pool.colFound', widthClass: 'w-32' },
];

/** Les tris du sélecteur du téléphone (les en-têtes de colonnes n'y sont pas) : ceux de la vue, dans l'ordre de ses colonnes. */
const POOL_CARD_SORTS: readonly SortColumn[] = ['artist', 'title', 'preview', 'status', 'found'];
const MODE_CARD_SORTS: readonly SortColumn[] = ['artist', 'title', 'lastUsedDate', 'usageCount', 'found'];
const COLUMN_LABELS: Readonly<Record<SortColumn, string>> = {
  artist: 'admin.pool.colArtist', title: 'admin.pool.colTitle', genre: 'admin.pool.colGenre', preview: 'admin.pool.colPreview',
  status: 'admin.pool.colStatus', usage: 'admin.pool.colUsage', lastUsedDate: 'admin.pool.colLastUsed', unlockDate: 'admin.pool.colUnlockDate',
  usageCount: 'admin.pool.colUsageCount', found: 'admin.pool.colFound',
};

/**
 * Le pool et sa pagination, en deux mises en page (`wide`, que la page lit sur `WIDE_SCREEN`) : le tableau sur PC (colonnes triables, case
 * « tout cocher » dans l'en-tête, en-têtes en casse normale ; les actions sont à gauche, contre la case) et une liste de cartes sur téléphone (`PoolTrackCardComponent`, avec un
 * sélecteur de tri et « Tout cocher »). « Tout cocher » coche la page affichée (la page filtrée et triée, pas tout le pool). La dernière
 * colonne dit la part des réponses qui ont trouvé **l'artiste ou le titre**, avec son effectif, grisée sous `SMALL_SAMPLE_ANSWERS` réponses. Une
 * ligne porte ses actions (`PoolRowActionsComponent` : écouter dans la ligne, modifier, supprimer, désactiver, menu « ⋯ ») et la case à cocher de la sélection
 * groupée. Le pool général sur PC n'a pas de feuille de détail : cliquer la ligne ne fait rien. La carte du téléphone et la vue d'un mode (lecture seule) ouvrent
 * la feuille de détail (`TrackDetailComponent`), qui a la fiche complète.
 */
@Component({
  selector: 'app-pool-table',
  imports: [AdminEmptyStateComponent, TranslatePipe, PoolStatusComponent, PoolTrackCardComponent, PoolRowActionsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0' },
  template: `
    <div class="rounded-xl flex flex-col overflow-hidden" style="background:var(--bg-surface)">
      @if (loading()) {
        <p class="text-sm p-5" style="color:var(--text-muted)">{{ 'admin.pool.checkingPreviews' | translate }}</p>
      } @else if (totalCount() === 0) {
        <app-admin-empty-state class="pt-4" messageKey="admin.pool.empty" />
      } @else if (wide()) {
        <div class="overflow-x-auto">
          <table class="w-full text-sm">
            <thead>
              <tr class="text-left text-xs" style="border-bottom:1px solid var(--border-medium);color:var(--text-muted)">
                @if (isPool()) {
                  <th class="pl-4 pr-1 py-2.5 w-8">
                    <input type="checkbox" [checked]="pageSelected()" (change)="togglePage.emit()" [disabled]="tracks().length === 0"
                      [attr.aria-label]="'admin.pool.checkPageLabel' | translate" class="w-4 h-4 cursor-pointer accent-(--color-accent-3)" data-testid="check-page" />
                  </th>
                }
                <th class="py-2.5 pr-2 w-px" [class.pl-4]="!isPool()"><span class="sr-only">{{ 'admin.pool.colActions' | translate }}</span></th>
                @for (col of columns(); track col.column) {
                  <th class="p-0" [class]="col.widthClass ?? ''" [attr.aria-sort]="ariaSort(col.column)">
                    <button type="button" (click)="sortBy.emit(col.column)"
                      class="w-full px-3 py-2.5 cursor-pointer select-none bg-transparent border-0 text-inherit text-left font-medium inline-flex items-center gap-1">
                      {{ col.labelKey | translate }}
                      @if (sort()?.column === col.column) {
                        <span class="text-[10px]">{{ sort()?.direction === 'asc' ? '▲' : '▼' }}</span>
                      }
                    </button>
                  </th>
                }
              </tr>
            </thead>
            <tbody>
              @for (t of tracks(); track t.id) {
                <tr class="transition-colors hover:bg-(--bg-inactive)" [class.cursor-pointer]="!isPool()" style="border-bottom:1px solid var(--border-subtle)"
                  (click)="!isPool() && open.emit(t)" [style.background]="rowBackground(t)">
                  @if (isPool()) {
                    <td class="pl-4 pr-1 py-2.5">
                      <input type="checkbox" (click)="$event.stopPropagation()" [checked]="selectedIds().includes(t.id)" (change)="toggleSelection.emit(t.id)"
                        [attr.aria-label]="label(t)" class="w-4 h-4 cursor-pointer accent-(--color-accent-3)" />
                    </td>
                  }
                  <td class="py-1 pr-2 w-px whitespace-nowrap" [class.pl-4]="!isPool()">
                    <app-pool-row-actions [track]="t" [view]="view()" [active]="activeId() === t.id" [playing]="playing()" [loading]="loadingId() === t.id"
                      [failed]="failedId() === t.id" [toggling]="togglingIds().includes(t.id)" [rechecking]="recheckingIds().includes(t.id)"
                      [forceAvailable]="forceAvailable()" [forceBlock]="forceBlocks()[t.id] ?? null" [forcing]="forcing()"
                      (listen)="listen.emit($event)" (edit)="edit.emit($event)" (delete)="delete.emit($event)" (toggleDisabled)="toggleDisabled.emit($event)"
                      (recheck)="recheck.emit($event)" (force)="force.emit($event)" (replace)="replace.emit($event)" />
                  </td>
                  <td class="px-3 py-2.5 font-medium max-w-[130px] truncate" [class.opacity-50]="t.isDisabled" style="color:var(--text-hi)">
                    @if (isPool()) {
                      {{ t.artist }}
                    } @else {
                      <button type="button" data-testid="open-track" (click)="open.emit(t); $event.stopPropagation()" class="max-w-full min-h-11 inline-flex items-center truncate bg-transparent border-0 p-0 text-inherit font-inherit text-left cursor-pointer underline-offset-2 hover:underline">{{ t.artist }}</button>
                    }
                  </td>
                  <td class="px-3 py-2.5 max-w-[150px] truncate" [class.opacity-50]="t.isDisabled" style="color:var(--text-muted)">{{ t.title }}</td>
                  @if (isPool()) {
                    <td class="px-3 py-2.5 max-w-[140px] truncate" [class.opacity-50]="t.isDisabled" style="color:var(--text-muted)"
                      [title]="t.genres.join(', ')" data-testid="genres">{{ t.genres.join(', ') }}</td>
                    <td class="px-3 py-2.5">
                      @if (t.preview === 'available') {
                        <span class="inline-flex items-center gap-1 text-xs font-medium" style="color:var(--color-success)">
                          <span class="w-1.5 h-1.5 rounded-full shrink-0" style="background:var(--color-success)"></span> {{ 'admin.pool.ok' | translate }}
                        </span>
                      } @else if (t.preview === 'missing') {
                        <span class="inline-flex items-center gap-1 text-xs font-medium" style="color:var(--color-fail)">
                          <span class="w-1.5 h-1.5 rounded-full shrink-0" style="background:var(--color-fail)"></span> {{ 'admin.pool.previewMissing' | translate }}
                          @if (missingFor(t); as days) {
                            <span class="font-normal" style="color:var(--text-muted)" data-testid="missing-since">{{ 'admin.pool.missingSince' | translate: { days } }}</span>
                          }
                        </span>
                      }
                    </td>
                    <td class="px-3 py-2.5"><app-pool-status [track]="t" /></td>
                    <td class="px-3 py-2.5">
                      <div class="flex flex-wrap items-center gap-1" data-testid="usage-badges">
                        @for (usage of t.usages; track usage.mode) {
                          <span class="text-xs px-2 py-0.5 rounded-full whitespace-nowrap" data-testid="usage-badge"
                            style="color:var(--text-light);border:1px solid var(--border-neutral)">{{ modeLabelKey(usage) | translate }}</span>
                        }
                        @if (!t.isUsed) {
                          <span class="text-xs whitespace-nowrap" style="color:var(--text-muted)">{{ 'admin.pool.neverPlayed' | translate }}</span>
                        }
                      </div>
                    </td>
                  } @else {
                    @let usage = usageIn(t);
                    <td class="px-3 py-2.5" style="color:var(--text-muted)">{{ usage?.lastUsedDate ?? '' }}</td>
                    <td class="px-3 py-2.5" style="color:var(--text-muted)">{{ usage?.unlockDate ?? '' }}</td>
                    <td class="px-3 py-2.5" style="color:var(--text-muted)">{{ usage?.usageCount ?? 0 }}</td>
                  }
                  @let rate = found(t);
                  <td class="px-3 py-2.5 tabular-nums whitespace-nowrap" [class.opacity-60]="rate !== null && small(t)">
                    <span data-testid="found-rate" [style.color]="rate === null ? 'var(--text-muted)' : (small(t) ? 'var(--text-faint)' : rateColorOf(rate))"
                      [title]="rate === null ? '' : ('admin.pool.foundHint' | translate: { count: answers(t) })">{{ rate === null ? '-' : rate + ' %' }}</span>
                    @if (rate !== null) {
                      <span class="text-xs ml-1" style="color:var(--text-faint)" data-testid="found-count">({{ answers(t) }})</span>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      } @else {
        <div class="flex items-center gap-2 px-4 py-2" style="border-bottom:1px solid var(--border-medium)">
          @if (isPool()) {
            <button type="button" (click)="togglePage.emit()" [disabled]="tracks().length === 0" data-testid="check-page"
              class="min-h-11 inline-flex items-center text-sm underline underline-offset-2 bg-transparent border-0 p-0 disabled:opacity-40" style="color:var(--text-hi)">
              {{ (pageSelected() ? 'admin.pool.uncheckPage' : 'admin.pool.checkPage') | translate: { count: tracks().length } }}
            </button>
          }
          <span class="flex-1"></span>
          <label for="pool-card-sort" class="sr-only">{{ 'admin.pool.sortBy' | translate }}</label>
          <select id="pool-card-sort" [value]="sort()?.column ?? ''" (change)="sortBy.emit($any($event.target).value)" data-testid="card-sort"
            class="min-h-11 text-sm rounded-lg px-3 outline-none cursor-pointer" style="background:var(--bg-surface);color:var(--text-light);border:1px solid var(--border-neutral)">
            <option value="" disabled>{{ 'admin.pool.sortBy' | translate }}</option>
            @for (column of cardSorts(); track column) {
              <option [value]="column">{{ columnLabel(column) | translate }}</option>
            }
          </select>
          @if (sort(); as current) {
            <button type="button" (click)="sortBy.emit(current.column)" data-testid="card-sort-direction"
              class="shrink-0 w-11 h-11 inline-flex items-center justify-center rounded-lg" style="color:var(--text-light);border:1px solid var(--border-neutral)"
              [attr.aria-label]="'admin.pool.sortDirection' | translate">{{ current.direction === 'asc' ? '▲' : '▼' }}</button>
          }
        </div>
        <ul>
          @for (t of tracks(); track t.id) {
            <li appPoolTrackCard [track]="t" [view]="view()" [selected]="selectedIds().includes(t.id)" [opened]="openId() === t.id" [now]="now()"
              [active]="activeId() === t.id" [playing]="playing()" [loading]="loadingId() === t.id" [failed]="failedId() === t.id"
              (listen)="listen.emit(t)" (edit)="edit.emit(t)" (delete)="delete.emit(t)" (toggleSelection)="toggleSelection.emit(t.id)" (open)="open.emit(t)"></li>
          }
        </ul>
      }

      @if (!loading() && totalCount() > 0) {
        <div class="flex items-center justify-between gap-2 px-4 py-3" style="border-top:1px solid var(--border-medium)">
          <span class="text-xs" style="color:var(--text-muted)">
            {{ filteredCount() }}
            @if (filteredCount() !== totalCount()) { / {{ totalCount() }} }
            {{ 'admin.pool.tracksCount' | translate }}
            @if (pages() > 1) { - {{ 'admin.pool.page' | translate: { current: page() + 1, total: pages() } }} }
          </span>
          @if (pages() > 1) {
            <div class="flex items-center gap-1">
              <button type="button" (click)="previousPage.emit()" [disabled]="page() === 0"
                class="px-2.5 py-1 min-h-11 min-w-11 lg:min-h-0 lg:min-w-0 text-xs rounded transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                style="background:var(--bg-inactive);color:var(--text-hi)">←</button>
              <button type="button" (click)="nextPage.emit()" [disabled]="page() >= pages() - 1"
                class="px-2.5 py-1 min-h-11 min-w-11 lg:min-h-0 lg:min-w-0 text-xs rounded transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                style="background:var(--bg-inactive);color:var(--text-hi)">→</button>
            </div>
          }
        </div>
      }
    </div>
  `,
})
export class PoolTableComponent {
  /** Les morceaux de la page affichée, déjà filtrés et triés. */
  readonly tracks = input.required<readonly PoolTrack[]>();
  /** La vue affichée : `pool` (le catalogue, avec ses actions) ou l'identifiant d'un mode (lecture seule). */
  readonly view = input<string>(POOL_VIEW);
  readonly selectedIds = input.required<readonly number[]>();
  /** PC (`lg` et plus) : le tableau ; sinon la liste de cartes. La page le lit sur `WIDE_SCREEN` (la présentation n'a pas accès à `core`). */
  readonly wide = input(true);
  /** L'instant d'« aujourd'hui » pour dire depuis combien de jours un extrait manque : celui de l'affichage, que les tests remplacent. */
  readonly now = input<Date>(new Date());
  readonly sort = input.required<PoolSort | null>();
  /** Page affichée, à partir de 0. */
  readonly page = input.required<number>();
  readonly pages = input.required<number>();
  /** Morceaux qui passent les filtres, et morceaux du pool en tout. */
  readonly filteredCount = input.required<number>();
  readonly totalCount = input.required<number>();
  readonly loading = input(false);
  /** Le morceau dont la feuille de détail est ouverte (sa ligne est marquée), `null` : aucun. */
  readonly openId = input<number | null>(null);
  /** Le morceau dont l'extrait est chargé dans le lecteur de la page (en lecture ou en pause), `null` : aucun. */
  readonly activeId = input<number | null>(null);
  readonly playing = input(false);
  /** Le morceau dont l'adresse d'extrait est en cours de demande. */
  readonly loadingId = input<number | null>(null);
  /** Le morceau dont la dernière lecture a échoué. */
  readonly failedId = input<number | null>(null);

  readonly sortBy = output<SortColumn>();
  readonly toggleSelection = output<number>();
  /** « Tout cocher » : la page entière, ou la décocher si elle l'est déjà. */
  readonly togglePage = output();
  /** Les morceaux dont une désactivation ou un contrôle d'extrait est en cours. */
  readonly togglingIds = input<readonly number[]>([]);
  readonly recheckingIds = input<readonly number[]>([]);
  /** L'API a dit les morceaux imposés (« Imposer pour demain » du menu de la ligne), ce qui empêche d'imposer chaque morceau (`null` : il peut l'être), un enregistrement en cours. */
  readonly forceAvailable = input(false);
  readonly forceBlocks = input<Readonly<Record<number, ForceBlock | null>>>({});
  readonly forcing = input(false);

  /** Une ligne choisie : la page ouvre la feuille de détail du morceau (téléphone, et vue d'un mode sur PC ; le pool général sur PC n'a plus de feuille). */
  readonly open = output<PoolTrack>();
  /** Les actions de la ligne : écouter dans la ligne, corriger l'artiste ou le titre, supprimer (ouvre la confirmation), désactiver ou réactiver, et le menu « ⋯ ». */
  readonly listen = output<PoolTrack>();
  readonly edit = output<PoolTrack>();
  readonly delete = output<PoolTrack>();
  readonly toggleDisabled = output<PoolTrack>();
  readonly recheck = output<PoolTrack>();
  readonly force = output<PoolTrack>();
  readonly replace = output<PoolTrack>();
  readonly previousPage = output();
  readonly nextPage = output();

  protected readonly isPool = computed(() => this.view() === POOL_VIEW);
  protected readonly columns = computed(() => (this.isPool() ? POOL_COLUMNS : MODE_COLUMNS));
  protected readonly cardSorts = computed(() => (this.isPool() ? POOL_CARD_SORTS : MODE_CARD_SORTS));
  /** Tous les morceaux de la page sont cochés (faux sur une page vide). */
  protected readonly pageSelected = computed(() => this.tracks().length > 0 && this.tracks().every(t => this.selectedIds().includes(t.id)));
  protected readonly label = trackLabel;

  protected columnLabel(column: SortColumn): string {
    return COLUMN_LABELS[column];
  }

  /** Le morceau dont la feuille est ouverte, puis les morceaux cochés : un fond chacun. */
  protected rowBackground(track: PoolTrack): string | null {
    if (this.openId() === track.id) return 'var(--bg-inactive)';
    return this.isPool() && this.selectedIds().includes(track.id) ? 'rgb(var(--rgb-accent-3) / 0.08)' : null;
  }
  protected readonly rateColorOf = rateColor;

  /** Part des réponses qui ont trouvé l'artiste ou le titre : tous modes dans le pool, ce mode dans sa vue. */
  protected found(track: PoolTrack): number | null {
    return anyFoundRate(track, this.isPool() ? null : this.view());
  }

  protected answers(track: PoolTrack): number {
    return answerCount(track, this.isPool() ? null : this.view());
  }

  /** Le taux repose sur trop peu de réponses : il est grisé. */
  protected small(track: PoolTrack): boolean {
    return isSmallSample(this.answers(track));
  }

  /** Ce que le mode de la vue dit du morceau. */
  protected usageIn(track: PoolTrack): ModeUsage | null {
    return usageOf(track, this.view());
  }

  /** Le libellé d'un mode : celui du registre, sinon son nom tel que le back le donne. */
  protected modeLabelKey(usage: ModeUsage): string {
    return modeView(usage.mode)?.labelKey ?? usage.mode;
  }

  /** Les jours depuis lesquels l'extrait manque, à dire à côté de l'état ; rien sous un jour (le couac d'une nuit) ni sans date. */
  protected missingFor(track: PoolTrack): number | null {
    const days = missingDays(track, this.now());
    return days !== null && days >= 1 ? days : null;
  }

  protected ariaSort(column: SortColumn): 'ascending' | 'descending' | 'none' {
    const sort = this.sort();
    if (sort?.column !== column) return 'none';
    return sort.direction === 'asc' ? 'ascending' : 'descending';
  }
}
