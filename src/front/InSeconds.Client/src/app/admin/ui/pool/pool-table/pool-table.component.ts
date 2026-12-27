import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SecondsPipe } from '../../../../ui/format/seconds.pipe';
import { PoolSort, SortColumn } from '../../../domain/pool-filters';
import { rateColor } from '../../../domain/challenge';
import { ForceBlock } from '../../../domain/forced-tracks';
import { PoolTrack, answerCount, anyFoundRate, heardRate, heardSeconds, isSmallSample, missingDays, trackLabel } from '../../../domain/pool-track';
import { PoolStatusComponent } from '../pool-status/pool-status.component';
import { PoolRowActionsComponent } from '../pool-row-actions/pool-row-actions.component';
import { PoolTrackCardComponent } from '../pool-track-card/pool-track-card.component';
import { AdminEmptyStateComponent } from '../../load-state/admin-empty-state.component';

interface Column {
  readonly column: SortColumn;
  readonly labelKey: string;
  readonly widthClass?: string;
}

/** Le morceau, son genre, son extrait, son statut, le taux de ceux qui l'ont trouvé au Défi, puis ce qu'il donne au Live (trouvé, écoute moyenne, votes). */
const COLUMNS: readonly Column[] = [
  { column: 'artist', labelKey: 'admin.pool.colArtist' },
  { column: 'title', labelKey: 'admin.pool.colTitle' },
  { column: 'genre', labelKey: 'admin.pool.colGenre' },
  { column: 'preview', labelKey: 'admin.pool.colPreview', widthClass: 'w-28' },
  { column: 'status', labelKey: 'admin.pool.colStatus', widthClass: 'w-24' },
  { column: 'found', labelKey: 'admin.pool.colFound', widthClass: 'w-32' },
  { column: 'liveFound', labelKey: 'admin.pool.colLiveFound', widthClass: 'w-32' },
  { column: 'liveListened', labelKey: 'admin.pool.colLiveListened', widthClass: 'w-32' },
  { column: 'votes', labelKey: 'admin.pool.colVotes', widthClass: 'w-32' },
];

/** Les tris du sélecteur du téléphone (les en-têtes de colonnes n'y sont pas), dans l'ordre des colonnes. */
const CARD_SORTS: readonly SortColumn[] = ['artist', 'title', 'preview', 'status', 'found', 'liveFound', 'liveListened', 'votes'];

/**
 * Le pool et sa pagination, en deux mises en page (`wide`, que la page lit sur `WIDE_SCREEN`) : le tableau sur PC (colonnes triables, case
 * « tout cocher » dans l'en-tête, en-têtes en casse normale ; les actions sont à gauche, contre la case) et une liste de cartes sur téléphone (`PoolTrackCardComponent`, avec un
 * sélecteur de tri et « Tout cocher »). « Tout cocher » coche la page affichée (la page filtrée et triée, pas tout le pool). La colonne
 * « Trouvé au Défi » dit la part des réponses qui ont trouvé **l'artiste ou le titre**, avec son effectif, grisée sous `SMALL_SAMPLE_ANSWERS` réponses ; les trois dernières, le Live (trouvé, écoute moyenne, votes). Une
 * ligne porte ses actions (`PoolRowActionsComponent` : écouter dans la ligne, modifier, supprimer, désactiver, menu « ⋯ ») et la case à cocher de la sélection
 * groupée. Sur PC il n'y a pas de feuille de détail : cliquer la ligne ne fait rien. La carte du téléphone ouvre
 * la feuille de détail (`TrackDetailComponent`), qui a la fiche complète.
 */
@Component({
  selector: 'app-pool-table',
  imports: [SecondsPipe, AdminEmptyStateComponent, TranslatePipe, PoolStatusComponent, PoolTrackCardComponent, PoolRowActionsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0' },
  template: `
    <div class="rounded-xl flex flex-col overflow-hidden bg-(--bg-surface)">
      @if (loading()) {
        <p class="text-sm p-5 text-(--text-muted)">{{ 'admin.pool.checkingPreviews' | translate }}</p>
      } @else if (totalCount() === 0) {
        <app-admin-empty-state class="pt-4" messageKey="admin.pool.empty" />
      } @else if (wide()) {
        <div class="overflow-x-auto">
          <table class="w-full text-sm">
            <thead>
              <tr class="text-left text-xs" style="border-bottom:1px solid var(--border-medium);color:var(--text-muted)">
                <th class="pl-4 pr-1 py-2.5 w-8">
                  <input type="checkbox" [checked]="pageSelected()" (change)="togglePage.emit()" [disabled]="tracks().length === 0"
                    [attr.aria-label]="'admin.pool.checkPageLabel' | translate" class="w-4 h-4 cursor-pointer accent-(--color-accent-3)" data-testid="check-page" />
                </th>
                <th class="py-2.5 pr-2 w-px"><span class="sr-only">{{ 'admin.pool.colActions' | translate }}</span></th>
                @for (col of columns; track col.column) {
                  <th class="p-0" [class]="col.widthClass ?? ''" [attr.aria-sort]="ariaSort(col.column)">
                    <button type="button" (click)="sortBy.emit(col.column)"
                      class="w-full px-3 py-2.5 cursor-pointer select-none bg-transparent border-0 text-inherit text-left font-medium inline-flex items-center gap-1">
                      {{ col.labelKey | translate }}
                      @if (sort()?.column === col.column) {
                        <span class="text-xs">{{ sort()?.direction === 'asc' ? '▲' : '▼' }}</span>
                      }
                    </button>
                  </th>
                }
              </tr>
            </thead>
            <tbody>
              @for (t of tracks(); track t.id) {
                <tr class="transition-colors hover:bg-(--bg-inactive)" style="border-bottom:1px solid var(--border-subtle)" [style.background]="rowBackground(t)">
                  <td class="pl-4 pr-1 py-2.5">
                    <input type="checkbox" [checked]="selectedIds().includes(t.id)" (change)="toggleSelection.emit(t.id)"
                      [attr.aria-label]="label(t)" class="w-4 h-4 cursor-pointer accent-(--color-accent-3)" />
                  </td>
                  <td class="py-1 pr-2 w-px whitespace-nowrap">
                    <app-pool-row-actions [track]="t" [active]="activeId() === t.id" [playing]="playing()" [loading]="loadingId() === t.id"
                      [failed]="failedId() === t.id" [toggling]="togglingIds().includes(t.id)" [rechecking]="recheckingIds().includes(t.id)"
                      [forceAvailable]="forceAvailable()" [forceBlock]="forceBlocks()[t.id] ?? null" [forcing]="forcing()"
                      (listen)="listen.emit($event)" (edit)="edit.emit($event)" (delete)="delete.emit($event)" (toggleDisabled)="toggleDisabled.emit($event)"
                      (recheck)="recheck.emit($event)" (force)="force.emit($event)" (replace)="replace.emit($event)" />
                  </td>
                  <td class="px-3 py-2.5 font-medium max-w-[130px] truncate text-(--text-hi)" [class.opacity-50]="t.isDisabled">
                    {{ t.artist }}
                  </td>
                  <td class="px-3 py-2.5 max-w-[150px] truncate text-(--text-muted)" [class.opacity-50]="t.isDisabled">{{ t.title }}</td>
                  <td class="px-3 py-2.5 max-w-[140px] truncate text-(--text-muted)" [class.opacity-50]="t.isDisabled"
                    [title]="t.genres.join(', ')" data-testid="genres">{{ t.genres.join(', ') }}</td>
                  <td class="px-3 py-2.5">
                    @if (t.preview === 'available') {
                      <span class="inline-flex items-center gap-1 text-xs font-medium text-(--color-success)">
                        <span class="w-1.5 h-1.5 rounded-full shrink-0 bg-(--color-success)"></span> {{ 'admin.pool.ok' | translate }}
                      </span>
                    } @else if (t.preview === 'missing') {
                      <span class="inline-flex items-center gap-1 text-xs font-medium text-(--color-fail)">
                        <span class="w-1.5 h-1.5 rounded-full shrink-0 bg-(--color-fail)"></span> {{ 'admin.pool.previewMissing' | translate }}
                        @if (missingFor(t); as days) {
                          <span class="font-normal text-(--text-muted)" data-testid="missing-since">{{ 'admin.pool.missingSince' | translate: { days } }}</span>
                        }
                      </span>
                    }
                  </td>
                  <td class="px-3 py-2.5"><app-pool-status [track]="t" /></td>
                  @let rate = found(t);
                  <td class="px-3 py-2.5 tabular-nums whitespace-nowrap" [class.opacity-60]="rate !== null && small(t)">
                    <span data-testid="found-rate" [style.color]="rate === null ? 'var(--text-muted)' : (small(t) ? 'var(--text-faint)' : rateColorOf(rate))"
                      [title]="rate === null ? '' : ('admin.pool.foundHint' | translate: { count: answers(t) })">{{ rate === null ? '-' : rate + ' %' }}</span>
                    @if (rate !== null) {
                      <span class="text-xs ml-1 text-(--text-faint)" data-testid="found-count">({{ answers(t) }})</span>
                    }
                  </td>
                  @let live = heard(t);
                  <td class="px-3 py-2.5 tabular-nums whitespace-nowrap" data-testid="live-found">
                    @if (live !== null) {
                      <span [style.color]="rateColorOf(live)" [title]="'admin.pool.foundHint' | translate: { count: t.heard!.answers }">{{ live }} %</span>&ngsp;<span class="text-xs text-(--text-faint)">({{ t.heard!.answers }})</span>
                    } @else {
                      <span class="text-xs whitespace-normal text-(--text-muted)">{{ t.heard ? ('admin.pool.liveTooFew' | translate: { count: t.heard.answers }) : '-' }}</span>
                    }
                  </td>
                  <td class="px-3 py-2.5 tabular-nums whitespace-nowrap text-(--text-muted)" data-testid="live-listened">{{ heardFor(t) === null ? '-' : (heardFor(t)! | appSeconds) }}</td>
                  <td class="px-3 py-2.5 text-xs whitespace-nowrap tabular-nums text-(--text-muted)" data-testid="votes">{{ t.feedback ? ('admin.pool.votes' | translate: { more: t.feedback.more, less: t.feedback.less }) : '-' }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      } @else {
        <div class="flex items-center gap-2 px-4 py-2" style="border-bottom:1px solid var(--border-medium)">
          <button type="button" (click)="togglePage.emit()" [disabled]="tracks().length === 0" data-testid="check-page"
            class="min-h-11 inline-flex items-center text-sm underline underline-offset-2 bg-transparent border-0 p-0 disabled:opacity-40 text-(--text-hi)">
            {{ (pageSelected() ? 'admin.pool.uncheckPage' : 'admin.pool.checkPage') | translate: { count: tracks().length } }}
          </button>
          <span class="flex-1"></span>
          <label for="pool-card-sort" class="sr-only">{{ 'admin.pool.sortBy' | translate }}</label>
          <select id="pool-card-sort" [value]="sort()?.column ?? ''" (change)="sortBy.emit($any($event.target).value)" data-testid="card-sort"
            class="min-h-11 text-sm rounded-lg px-3 outline-none cursor-pointer" style="background:var(--bg-surface);color:var(--text-light);border:1px solid var(--border-neutral)">
            <option value="" disabled>{{ 'admin.pool.sortBy' | translate }}</option>
            @for (column of cardSorts; track column) {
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
            <li appPoolTrackCard [track]="t" [selected]="selectedIds().includes(t.id)" [now]="now()"
              [active]="activeId() === t.id" [playing]="playing()" [loading]="loadingId() === t.id" [failed]="failedId() === t.id"
              (listen)="listen.emit(t)" (edit)="edit.emit(t)" (delete)="delete.emit(t)" (toggleSelection)="toggleSelection.emit(t.id)" (open)="open.emit(t)"></li>
          }
        </ul>
      }

      @if (!loading() && totalCount() > 0) {
        <div class="flex items-center justify-between gap-2 px-4 py-3" style="border-top:1px solid var(--border-medium)">
          <span class="text-xs text-(--text-muted)">
            {{ filteredCount() }}
            @if (filteredCount() !== totalCount()) { / {{ totalCount() }} }
            {{ 'admin.pool.tracksCount' | translate }}
            @if (pages() > 1) { - {{ 'admin.pool.page' | translate: { current: page() + 1, total: pages() } }} }
          </span>
          @if (pages() > 1) {
            <div class="flex items-center gap-1">
              <button type="button" (click)="previousPage.emit()" [disabled]="page() === 0"
                class="px-2.5 py-1 min-h-11 min-w-11 lg:min-h-0 lg:min-w-0 text-xs rounded transition-colors disabled:opacity-30 disabled:cursor-not-allowed bg-(--bg-inactive) text-(--text-hi)"
               >←</button>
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

  /** Une ligne choisie : la page ouvre la feuille de détail du morceau (téléphone seulement : sur PC il n'y a pas de feuille). */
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

  protected readonly columns = COLUMNS;
  protected readonly cardSorts = CARD_SORTS;
  /** Tous les morceaux de la page sont cochés (faux sur une page vide). */
  protected readonly pageSelected = computed(() => this.tracks().length > 0 && this.tracks().every(t => this.selectedIds().includes(t.id)));
  protected readonly label = trackLabel;

  protected columnLabel(column: SortColumn): string {
    return COLUMNS.find(c => c.column === column)!.labelKey;
  }

  /** Le fond d'un morceau coché. */
  protected rowBackground(track: PoolTrack): string | null {
    return this.selectedIds().includes(track.id) ? 'rgb(var(--rgb-accent-3) / 0.08)' : null;
  }
  protected readonly rateColorOf = rateColor;

  /** Part des réponses qui ont trouvé l'artiste ou le titre, tous modes confondus. */
  protected readonly found = anyFoundRate;
  protected readonly answers = answerCount;

  /** Au Live : la part trouvée et l'écoute moyenne, `null` avec trop peu de réponses. */
  protected readonly heard = heardRate;
  protected readonly heardFor = heardSeconds;

  /** Le taux repose sur trop peu de réponses : il est grisé. */
  protected small(track: PoolTrack): boolean {
    return isSmallSample(this.answers(track));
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
