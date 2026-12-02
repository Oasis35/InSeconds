import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PLAYED_BY_NONE, PoolFilters, PreviewFilter, StatusFilter, activeFieldFilterCount, hasActiveFilters } from '../../../domain/pool-filters';
import { LONG_MISSING_DAYS } from '../../../domain/pool-track';
import { MODE_VIEWS, POOL_VIEW } from '../../../domain/pool-views';

const FIELD_STYLE = 'background:var(--bg-surface);color:var(--text-light)';

/**
 * Filtres du tableau, un par colonne affichée : le texte (artiste, titre, ou les deux collés) dans les deux vues. Dans la vue
 * générale : le genre, l'état de l'extrait, le statut (disponible, utilisé, désactivé, comme la colonne Statut) et « Joué par »
 * (tous, aucun mode, ou un mode). Dans la vue d'un mode, qui n'a ni Preview ni Statut : la plage de dernière utilisation.
 * Chaque champ a son libellé (masqué à l'écran, lu par les lecteurs d'écran). Sur téléphone, seul le texte reste affiché : les autres
 * filtres se déplient au clic sur « Filtres », qui compte ceux qui sont actifs ; sur PC (`lg`), tout est affiché.
 */
@Component({
  selector: 'app-pool-filter-bar',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-wrap items-center gap-2">
      <label for="pool-filter-text" class="sr-only">{{ 'admin.pool.searchPlaceholder' | translate }}</label>
      <input id="pool-filter-text" type="text" [value]="filters().text"
        (input)="textChange.emit($any($event.target).value)"
        [placeholder]="'admin.pool.searchPlaceholder' | translate"
        class="flex-1 min-w-36 text-sm rounded-lg px-3 py-1.5 outline-none"
        style="background:var(--bg-surface);color:var(--text-hi)" />

      <button type="button" (click)="open.set(!open())" [attr.aria-expanded]="open()" aria-controls="pool-filter-fields"
        class="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-(--radius-button) text-sm hover:bg-(--bg-inactive)"
        style="border:1px solid var(--border-neutral);color:var(--text-hi)" data-testid="pool-filters-toggle">
        {{ (fieldCount() > 0 ? 'admin.pool.filtersActive' : 'admin.pool.filters') | translate: { count: fieldCount() } }}
        <span aria-hidden="true">{{ open() ? '▴' : '▾' }}</span>
      </button>

      <div id="pool-filter-fields" [class]="open() ? 'w-full flex flex-wrap items-center gap-2 lg:contents' : 'hidden lg:contents'">
      @if (isPool()) {
        <label for="pool-filter-genre" class="sr-only">{{ 'admin.pool.allGenres' | translate }}</label>
        <select id="pool-filter-genre" [value]="filters().genre" (change)="genreChange.emit($any($event.target).value)"
          class="text-sm rounded-lg px-3 py-1.5 outline-none cursor-pointer" [style]="fieldStyle">
          <option value="">{{ 'admin.pool.allGenres' | translate }}</option>
          <option value="none">{{ 'admin.pool.noGenre' | translate }}</option>
          @for (genre of genres(); track genre) {
            <option [value]="genre">{{ genre }}</option>
          }
        </select>

        <label for="pool-filter-preview" class="sr-only">{{ 'admin.pool.allPreviews' | translate }}</label>
        <select id="pool-filter-preview" [value]="filters().preview" (change)="previewChange.emit($any($event.target).value)"
          class="text-sm rounded-lg px-3 py-1.5 outline-none cursor-pointer" [style]="fieldStyle">
          <option value="all">{{ 'admin.pool.allPreviews' | translate }}</option>
          <option value="ok">{{ 'admin.pool.previewOk' | translate }}</option>
          <option value="missing">{{ 'admin.pool.previewMissing' | translate }}</option>
          <option value="missingActive">{{ 'admin.pool.previewMissingActive' | translate }}</option>
          <option value="missingLong">{{ 'admin.pool.previewMissingLong' | translate: { days: longMissingDays } }}</option>
        </select>

        <label for="pool-filter-status" class="sr-only">{{ 'admin.pool.allStatuses' | translate }}</label>
        <select id="pool-filter-status" [value]="filters().status" (change)="statusChange.emit($any($event.target).value)"
          class="text-sm rounded-lg px-3 py-1.5 outline-none cursor-pointer" [style]="fieldStyle">
          <option value="all">{{ 'admin.pool.allStatuses' | translate }}</option>
          <option value="available">{{ 'admin.pool.available' | translate }}</option>
          <option value="used">{{ 'admin.pool.used' | translate }}</option>
          <option value="disabled">{{ 'admin.pool.disabledFilter' | translate }}</option>
        </select>

        <label for="pool-filter-played-by" class="sr-only">{{ 'admin.pool.allPlayedBy' | translate }}</label>
        <select id="pool-filter-played-by" [value]="filters().playedBy" (change)="playedByChange.emit($any($event.target).value)"
          class="text-sm rounded-lg px-3 py-1.5 outline-none cursor-pointer" [style]="fieldStyle">
          <option value="">{{ 'admin.pool.allPlayedBy' | translate }}</option>
          <option [value]="noMode">{{ 'admin.pool.playedByNone' | translate }}</option>
          @for (mode of modes; track mode.id) {
            <option [value]="mode.id">{{ 'admin.pool.playedBy' | translate: { mode: (mode.labelKey | translate) } }}</option>
          }
        </select>
      }

      @if (!isPool()) {
        <label for="pool-filter-lastused-from" class="sr-only">{{ 'admin.pool.lastUsedFrom' | translate }}</label>
        <input id="pool-filter-lastused-from" type="date" [value]="filters().lastUsedFrom"
          (change)="lastUsedFromChange.emit($any($event.target).value)"
          [title]="'admin.pool.lastUsedFrom' | translate"
          class="text-sm rounded-lg px-3 py-1.5 outline-none" [style]="fieldStyle" />

        <label for="pool-filter-lastused-to" class="sr-only">{{ 'admin.pool.lastUsedTo' | translate }}</label>
        <input id="pool-filter-lastused-to" type="date" [value]="filters().lastUsedTo"
          (change)="lastUsedToChange.emit($any($event.target).value)"
          [title]="'admin.pool.lastUsedTo' | translate"
          class="text-sm rounded-lg px-3 py-1.5 outline-none" [style]="fieldStyle" />
      }
      </div>

      @if (active()) {
        <button type="button" (click)="resetFilters.emit()" class="text-xs transition-colors px-1" style="color:var(--text-muted)">
          {{ 'admin.pool.resetFilters' | translate }}
        </button>
      }
    </div>
  `,
})
export class PoolFilterBarComponent {
  protected readonly longMissingDays = LONG_MISSING_DAYS;
  readonly filters = input.required<PoolFilters>();
  /** La vue affichée : `pool`, ou l'identifiant d'un mode. */
  readonly view = input<string>(POOL_VIEW);
  /** Les genres que le pool contient, de quoi proposer le filtre « Genre ». */
  readonly genres = input<readonly string[]>([]);

  readonly textChange = output<string>();
  readonly previewChange = output<PreviewFilter>();
  readonly playedByChange = output<string>();
  readonly genreChange = output<string>();
  readonly statusChange = output<StatusFilter>();
  readonly lastUsedFromChange = output<string>();
  readonly lastUsedToChange = output<string>();
  readonly resetFilters = output();

  protected readonly fieldStyle = FIELD_STYLE;
  protected readonly modes = MODE_VIEWS;
  protected readonly noMode = PLAYED_BY_NONE;
  protected readonly isPool = computed(() => this.view() === POOL_VIEW);
  protected readonly active = computed(() => hasActiveFilters(this.filters()));
  protected readonly fieldCount = computed(() => activeFieldFilterCount(this.filters()));
  /** Les filtres hors texte sont dépliés (téléphone seulement : sur PC ils le sont toujours). */
  protected readonly open = signal(false);
}
