import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { errorMessageKey } from '../../../core/errors/error-messages';
import { WIDE_SCREEN } from '../../../core/layout/wide-screen';
import { AdminPlayersStore } from '../../data-access/players.store';
import { StreakBucketKey } from '../../domain/registered-player';
import { AdminEmptyStateComponent } from '../../ui/load-state/admin-empty-state.component';
import { AdminLoadErrorComponent } from '../../ui/load-state/admin-load-error.component';
import { PlayerCardComponent } from '../../ui/players/player-card/player-card.component';
import { PlayerRowComponent } from '../../ui/players/player-row/player-row.component';
import { PlayersFiltersComponent } from '../../ui/players/players-filters/players-filters.component';
import { PlayersLoyaltyComponent } from '../../ui/players/players-loyalty/players-loyalty.component';

const STREAK_BUCKETS: ReadonlySet<string> = new Set(['oneDay', 'short', 'long']);

/**
 * `/admin/joueurs` : les comptes inscrits, les plus récemment vus d'abord (ou les derniers inscrits, au choix), avec un filtre texte et des
 * pastilles-compteurs qui sont des filtres (récents, testeurs, contributeurs, séries). Choisir un compte ouvre sa page
 * (`/admin/joueurs/<id>`, `PlayerPage`). Sur PC, un tableau ; sur téléphone, une carte par compte.
 * La liste est relue à chaque ouverture, sans quitter l'écran : le store est celui de `PlayersSectionPage`, revenir d'un joueur retrouve les filtres ; un échec de lecture se réessaie sur place.
 */
@Component({
  selector: 'app-admin-players-page',
  imports: [
    TranslatePipe, AdminEmptyStateComponent, AdminLoadErrorComponent, PlayerRowComponent, PlayerCardComponent,
    PlayersFiltersComponent, PlayersLoyaltyComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex w-full min-w-0 justify-center' },
  template: `
    <h1 class="sr-only">{{ 'admin.nav.players' | translate }}</h1>
    <section class="flex flex-col gap-4 w-full max-w-2xl lg:max-w-none" data-testid="admin-players-page">
      @if (store.isFulfilled() && store.players().length > 0) {
        <app-players-loyalty [streaks]="store.streaks()" [nextDayReturnRate]="store.nextDayReturnRate()" [activeBucket]="activeBucket()"
          (bucketChange)="store.toggleCountFilter($event)" (cleared)="store.clearCountFilter()" />
      }
      <div class="rounded-xl flex flex-col overflow-hidden bg-(--bg-surface)">
        <div class="flex flex-wrap items-center justify-between gap-3 p-4">
          <h2 class="text-sm font-semibold text-(--text-muted)">{{ 'admin.players.title' | translate }}</h2>
          <label for="players-filter-text" class="sr-only">{{ 'admin.players.filterPlaceholder' | translate }}</label>
          <input id="players-filter-text" type="search"
            [value]="store.filter()"
            (input)="store.setFilter($any($event.target).value)"
            [placeholder]="'admin.players.filterPlaceholder' | translate"
            class="app-input w-full sm:w-56 px-3 py-2 rounded-lg text-sm outline-none" />
        </div>

        @if (store.isFulfilled() && store.players().length > 0) {
          <app-players-filters class="px-4 pb-3" [totalCount]="store.players().length" [recentCount]="store.recentCount()" [testerCount]="store.testerCount()" [contributorCount]="store.contributorCount()" [notifiedCount]="store.notifiedCount()"
            [active]="store.countFilter()"
            [sort]="store.sort()" (toggled)="store.toggleCountFilter($event)" (cleared)="store.clearCountFilter()" (sortToggled)="store.toggleCreatedSort()" />
        }

        @if (store.error(); as error) {
          <div class="px-4 pb-4">
            <app-admin-load-error [messageKey]="messageKey(error.code)" [traceId]="error.traceId" (retry)="store.load()" />
          </div>
        } @else if (!store.isFulfilled()) {
          <p class="text-sm px-4 pb-4 text-(--text-muted)" role="status" data-testid="players-loading">{{ 'admin.players.loading' | translate }}</p>
        } @else if (store.players().length === 0) {
          <app-admin-empty-state messageKey="admin.players.empty" />
        } @else if (store.filteredPlayers().length === 0) {
          <app-admin-empty-state messageKey="admin.players.noMatch" actionKey="admin.common.clearFilters" (action)="store.clearFilters()" />
        } @else if (!wide()) {
          <ul class="flex flex-col">
            @for (player of store.filteredPlayers(); track player.id) {
              <li appPlayerCard [player]="player" (opened)="show(player.id)"></li>
            }
          </ul>
        } @else {
          <div class="overflow-x-auto">
            <table class="w-full text-sm">
              <thead>
                <tr class="text-left text-xs" style="border-bottom:1px solid var(--border-medium);color:var(--text-muted)">
                  <th class="px-4 py-2.5">{{ 'admin.players.colPseudo' | translate }}</th>
                  <th class="px-3 py-2.5">{{ 'admin.players.colEmail' | translate }}</th>
                  <th class="p-0 whitespace-nowrap" [attr.aria-sort]="store.sort() === 'created' ? 'descending' : 'none'">
                    <button type="button" data-testid="sort-created-column" (click)="store.toggleCreatedSort()"
                      class="w-full px-3 py-2.5 cursor-pointer select-none bg-transparent border-0 text-inherit inline-flex items-center gap-1">
                      {{ 'admin.players.colCreated' | translate }}
                      @if (store.sort() === 'created') { <span class="text-xs" aria-hidden="true">▼</span> }
                    </button>
                  </th>
                  <th class="px-3 py-2.5 text-right">{{ 'admin.players.colGames' | translate }}</th>
                  <th class="px-3 py-2.5 text-right">{{ 'admin.players.colStreak' | translate }}</th>
                  <th class="px-3 py-2.5 text-right">{{ 'admin.players.colFreezes' | translate }}</th>
                  <th class="px-3 py-2.5">{{ 'admin.players.colPermissions' | translate }}</th>
                  <th class="px-3 py-2.5 whitespace-nowrap">{{ 'admin.players.colLastSeen' | translate }}</th>
                </tr>
              </thead>
              <tbody>
                @for (player of store.filteredPlayers(); track player.id) {
                  <tr appPlayerRow [player]="player" (opened)="show(player.id)"></tr>
                }
              </tbody>
            </table>
          </div>
        }
      </div>
    </section>
  `,
})
export class PlayersPage {
  protected readonly store = inject(AdminPlayersStore);
  protected readonly messageKey = errorMessageKey;
  private readonly router = inject(Router);
  /** PC : le tableau ; téléphone : les cartes. */
  protected readonly wide = inject(WIDE_SCREEN);
  /** La tranche de séries posée par le filtre en cours, pour le bloc des séries ; `null` si le filtre est autre. */
  protected readonly activeBucket = computed(() => {
    const filter = this.store.countFilter();
    return filter !== null && STREAK_BUCKETS.has(filter) ? (filter as StreakBucketKey) : null;
  });

  constructor() {
    void this.store.open();
  }

  protected show(playerId: string): void {
    void this.router.navigate(['/admin/joueurs', playerId]);
  }
}
