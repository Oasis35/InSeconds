import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { errorMessageKey } from '../../../core/errors/error-messages';
import { AdminGroupsStore } from '../../data-access/groups.store';
import { GroupRowComponent } from '../../ui/groups/group-row/group-row.component';
import { AdminEmptyStateComponent } from '../../ui/load-state/admin-empty-state.component';
import { AdminLoadErrorComponent } from '../../ui/load-state/admin-load-error.component';

/**
 * `/admin/groupes` : les groupes, le plus récent d'abord, avec un filtre texte (nom ou créateur). Choisir un groupe ouvre sa page (`GroupPage`), où sont ses
 * membres et sa modération. Au large, un en-tête de colonnes au-dessus des lignes ; à l'étroit, chaque ligne s'empile en carte. Un échec de lecture se
 * réessaie sur place. Le store est partagé avec la page d'un groupe (`GroupsSectionPage`) : revenir ici retrouve le filtre et relit sans vider la liste.
 */
@Component({
  selector: 'app-admin-groups-page',
  imports: [TranslatePipe, AdminEmptyStateComponent, AdminLoadErrorComponent, GroupRowComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex w-full min-w-0 justify-center' },
  template: `
    <h1 class="sr-only">{{ 'admin.nav.groups' | translate }}</h1>
    <section class="flex w-full min-w-0 max-w-2xl flex-col gap-4 lg:max-w-none" data-testid="admin-groups-page">
      <div class="@container rounded-xl flex flex-col overflow-hidden bg-(--bg-surface)">
        <div class="flex flex-wrap items-center justify-between gap-3 p-4">
          <h2 class="text-sm font-semibold text-(--text-muted)">
            {{ 'admin.groups.title' | translate }}
            @if (store.isFulfilled() && store.groups().length > 0) {
              <span class="font-normal tabular-nums" data-testid="groups-count">· {{ store.groups().length }}</span>
            }
          </h2>
          <label for="groups-filter-text" class="sr-only">{{ 'admin.groups.filterPlaceholder' | translate }}</label>
          <input id="groups-filter-text" type="search"
            [value]="store.filter()"
            (input)="store.setFilter($any($event.target).value)"
            [placeholder]="'admin.groups.filterPlaceholder' | translate"
            class="app-input w-full sm:w-56 px-3 py-2 rounded-lg text-sm outline-none" />
        </div>

        @if (store.error(); as error) {
          <div class="px-4 pb-4">
            <app-admin-load-error [messageKey]="messageKey(error.code)" [traceId]="error.traceId" (retry)="store.load()" />
          </div>
        } @else if (!store.isFulfilled()) {
          <p class="text-sm px-4 pb-4 text-(--text-muted)" role="status" data-testid="groups-loading">{{ 'admin.groups.loading' | translate }}</p>
        } @else if (store.groups().length === 0) {
          <app-admin-empty-state messageKey="admin.groups.empty" />
        } @else if (store.filteredGroups().length === 0) {
          <app-admin-empty-state messageKey="admin.groups.noMatch" actionKey="admin.common.clearFilters" (action)="store.setFilter('')" />
        } @else {
          <div class="hidden @xl:grid @xl:grid-cols-[minmax(0,2fr)_5rem_minmax(0,1fr)] gap-3 px-4 py-2.5 text-xs"
            style="border-top:1px solid var(--border-medium);color:var(--text-muted)" aria-hidden="true">
            <span>{{ 'admin.groups.colName' | translate }}</span>
            <span class="text-right">{{ 'admin.groups.colMembers' | translate }}</span>
            <span>{{ 'admin.groups.colOwner' | translate }}</span>
          </div>
          <ul class="flex flex-col">
            @for (group of store.filteredGroups(); track group.id) {
              <li appGroupRow [group]="group" (opened)="show(group.id)"></li>
            }
          </ul>
        }
      </div>
    </section>
  `,
})
export class GroupsPage {
  protected readonly store = inject(AdminGroupsStore);
  protected readonly messageKey = errorMessageKey;
  private readonly router = inject(Router);

  constructor() {
    void this.store.open();
  }

  /** La page du groupe : l'adresse s'empile, Retour revient à la liste. */
  protected show(groupId: number): void {
    void this.router.navigate(['/admin/groupes', groupId]);
  }
}
