import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { errorMessageKey } from '../../../core/errors/error-messages';
import { WIDE_SCREEN } from '../../../core/layout/wide-screen';
import { AdminGroupsStore } from '../../data-access/groups.store';
import { AdminSearchStore } from '../../data-access/admin-search.store';
import { AdminDetailComponent } from '../../ui/detail/admin-detail.component';
import { GroupDetailComponent } from '../../ui/groups/group-detail/group-detail.component';
import { GroupRowComponent } from '../../ui/groups/group-row/group-row.component';
import { AdminEmptyStateComponent } from '../../ui/load-state/admin-empty-state.component';
import { AdminLoadErrorComponent } from '../../ui/load-state/admin-load-error.component';
import { injectDetailParam } from '../detail/detail-param';

/**
 * `/admin/groupes` : les groupes, le plus récent d'abord, avec un filtre texte (nom ou créateur). Choisir un groupe ouvre sa feuille de détail
 * (`?groupe=<id>` : plein écran sur téléphone, colonne à droite de la liste sur PC) : ses membres, lus à ce moment-là (chacun peut être retiré, ou devenir
 * créateur), puis sa modération : renommer, remettre un nom inapproprié à zéro, supprimer. Après chaque action, la liste et les membres sont
 * relus. L'admin ne voit jamais le code d'invitation. Au large, un en-tête de colonnes au-dessus des lignes ; à l'étroit (téléphone, ou liste rétrécie
 * par la feuille ouverte), chaque ligne s'empile en carte. La liste n'est lue qu'à l'ouverture de la page ; un échec de lecture se réessaie sur place.
 */
@Component({
  selector: 'app-admin-groups-page',
  imports: [TranslatePipe, AdminDetailComponent, AdminEmptyStateComponent, AdminLoadErrorComponent, GroupRowComponent, GroupDetailComponent],
  providers: [AdminGroupsStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex w-full min-w-0 justify-center' },
  template: `
    <h1 class="sr-only">{{ 'admin.nav.groups' | translate }}</h1>
    <!-- PC, feuille ouverte : deux colonnes, comme l'écran Playlists. -->
    <div [class]="selected() ? 'grid w-full min-w-0 max-w-2xl gap-4 lg:max-w-none lg:grid-cols-2 lg:items-start' : 'flex w-full min-w-0 max-w-2xl flex-col lg:max-w-none'">
    <section class="flex min-w-0 flex-col gap-4" data-testid="admin-groups-page">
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
              <li appGroupRow [group]="group" [open]="selected()?.id === group.id" (opened)="detail.open(group.id.toString())"></li>
            }
          </ul>
        }
      </div>
    </section>

    @if (selected(); as group) {
      <app-admin-detail [heading]="group.name" [mode]="wide() ? 'inline' : 'modal'" [contentKey]="group.id" (closed)="detail.close()">
        <app-group-detail [group]="group" [members]="store.selectedMembers()?.members ?? null" [membersStatus]="store.selectedMembers()?.status ?? 'loading'"
          [pending]="store.pendingIds().includes(group.id)" [errorKey]="errorKeyOf(group.id)"
          (renamed)="store.renameGroup(group.id, $event)" (resetNameRequested)="store.resetGroupName(group.id)"
          (removeRequested)="store.removeGroup(group.id)"
          (memberOpened)="openMember($event)" (ownerChanged)="store.transferOwner(group.id, $event)" (memberRemoved)="store.removeMember(group.id, $event.pseudo, $event.successor)" />
      </app-admin-detail>
    }
    </div>
  `,
})
export class GroupsPage {
  protected readonly store = inject(AdminGroupsStore);
  private readonly search = inject(AdminSearchStore);
  private readonly router = inject(Router);
  protected readonly messageKey = errorMessageKey;
  /** PC : la feuille en colonne à droite, la liste reste visible ; téléphone : la feuille plein écran. */
  protected readonly wide = inject(WIDE_SCREEN);
  /** La feuille de détail d'un groupe : son identifiant dans l'adresse (`?groupe=…`), Retour la ferme. */
  protected readonly detail = injectDetailParam('groupe');
  protected readonly selected = computed(() => {
    const value = this.detail.value();
    if (value === null) return null;
    return this.store.groups().find(g => g.id === Number(value)) ?? null;
  });

  constructor() {
    // Les membres se lisent pour le groupe de l'adresse ; la feuille fermée (ou un lien périmé) la remet à zéro.
    effect(() => {
      const value = this.detail.value();
      const id = value === null || Number.isNaN(Number(value)) ? null : Number(value);
      untracked(() => void this.store.show(id));
    });
    // Un groupe de l'adresse que la liste ne connaît pas (supprimé, lien périmé) : la feuille se referme.
    effect(() => {
      if (this.store.isFulfilled() && this.detail.value() !== null && this.selected() === null) untracked(() => this.detail.close());
    });

    void this.store.load();
  }

  /** Un membre ouvre sa fiche (page Joueurs, feuille `?joueur=`) : l'adresse s'empile, Retour revient à la feuille du groupe. Pseudo introuvable : rien ne se passe. */
  protected async openMember(pseudo: string): Promise<void> {
    const player = await this.search.playerByPseudo(pseudo);
    if (player) await this.router.navigate(['/admin', 'joueurs'], { queryParams: { joueur: player.id } });
  }

  /** La clé de traduction du refus de la dernière action sur ce groupe, `null` si elle n'a pas été refusée. */
  protected errorKeyOf(groupId: number): string | null {
    const failure = this.store.actionError();
    return failure?.groupId === groupId ? errorMessageKey(failure.error.code) : null;
  }
}
