import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { map } from 'rxjs';
import { errorMessageKey } from '../../../core/errors/error-messages';
import { AdminSearchStore } from '../../data-access/admin-search.store';
import { AdminGroupsStore } from '../../data-access/groups.store';
import { GroupMembersComponent } from '../../ui/groups/group-members/group-members.component';
import { GroupModerationComponent } from '../../ui/groups/group-moderation/group-moderation.component';
import { AdminLoadErrorComponent } from '../../ui/load-state/admin-load-error.component';

/**
 * `/admin/groupes/<id>` : un groupe, ses membres (chacun peut être retiré, ou devenir créateur) et sa modération (renommer, remettre un nom inapproprié à
 * zéro, supprimer). Après chaque action, la liste et les membres sont relus ; un groupe supprimé, ou vidé de son dernier membre, ramène à la liste. Jamais
 * le code d'invitation. Le store est celui de la liste : y revenir retrouve son filtre.
 */
@Component({
  selector: 'app-admin-group-page',
  imports: [RouterLink, TranslatePipe, AdminLoadErrorComponent, GroupMembersComponent, GroupModerationComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex w-full min-w-0 justify-center' },
  template: `
    <section class="flex w-full min-w-0 max-w-2xl flex-col gap-4 lg:max-w-none" data-testid="admin-group-page">
      <a routerLink="/admin/groupes" class="-mb-3 inline-flex min-h-11 items-center self-start text-sm text-(--color-accent-2) hover:underline" data-testid="back-to-groups">‹ {{ 'admin.nav.groups' | translate }}</a>
      @if (store.error(); as error) {
        <app-admin-load-error [messageKey]="messageKey(error.code)" [traceId]="error.traceId" (retry)="store.load()" />
      } @else if (group(); as g) {
        <header class="min-w-0">
          <h1 class="wrap-anywhere text-2xl font-bold text-(--text-hi)" data-testid="group-name">{{ g.name }}</h1>
          <p class="text-sm text-(--text-muted) wrap-anywhere" data-testid="group-facts">{{ 'admin.groups.colOwner' | translate }} {{ g.ownerPseudo ?? '-' }}</p>
        </header>
        <div class="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:items-start">
          <!-- Téléphone : la modération d'abord, elle ne se cherche pas sous une longue liste ; PC : à droite des membres. -->
          <app-group-moderation class="lg:order-last" [group]="g" [pending]="store.pendingIds().includes(g.id)" [errorKey]="errorKeyOf(g.id)"
            (renamed)="store.renameGroup(g.id, $event)" (resetNameRequested)="store.resetGroupName(g.id)" (removeRequested)="leaveIfGone(g.id, store.removeGroup(g.id))" />
          <app-group-members [groupId]="g.id" [members]="store.selectedMembers()?.members ?? null" [status]="store.selectedMembers()?.status ?? 'loading'"
            [pending]="store.pendingIds().includes(g.id)" [errorKey]="errorKeyOf(g.id)"
            (memberOpened)="openMember($event)" (ownerChanged)="store.transferOwner(g.id, $event)" (removed)="leaveIfGone(g.id, store.removeMember(g.id, $event.pseudo, $event.successor))" />
        </div>
      } @else if (store.isFulfilled() && checkedId() === id()) {
        <p class="text-sm text-(--text-muted)" role="status" data-testid="group-unknown">{{ 'admin.groups.unknown' | translate }}</p>
      } @else {
        <p class="text-sm text-(--text-muted)" role="status" data-testid="group-loading">{{ 'admin.groups.loadingOne' | translate }}</p>
      }
    </section>
  `,
})
export class GroupPage {
  protected readonly store = inject(AdminGroupsStore);
  protected readonly messageKey = errorMessageKey;
  private readonly search = inject(AdminSearchStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  /** Le groupe de l'adresse : la recherche globale peut mener d'un groupe à l'autre sans quitter la page. */
  protected readonly id = toSignal(this.route.paramMap.pipe(map(params => Number(params.get('id')))), { initialValue: Number(this.route.snapshot.paramMap.get('id')) });
  /** Le dernier groupe cherché dans une liste relue exprès : avant elle, un groupe absent est peut-être tout neuf, pas supprimé. */
  protected readonly checkedId = signal<number | null>(null);
  protected readonly group = computed(() => this.store.groups().find(g => g.id === this.id()) ?? null);

  private left = false;

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => {
        void this.store.show(id);
        void this.store.open().then(() => this.checkedId.set(id));
      });
    });
    // La page quittée, le groupe se referme : le rouvrir relit ses membres.
    inject(DestroyRef).onDestroy(() => {
      this.left = true;
      void this.store.show(null);
    });
  }

  /** Un membre ouvre sa page : l'adresse s'empile, Retour revient au groupe. Pseudo introuvable : rien ne se passe. */
  protected async openMember(pseudo: string): Promise<void> {
    const player = await this.search.playerByPseudo(pseudo);
    if (player) await this.router.navigate(['/admin', 'joueurs', player.id]);
  }

  /** Une action qui a pu supprimer ce groupe : s'il n'est plus dans la liste relue, elle prend la place de sa page. L'admin parti ailleurs entre-temps y reste. */
  protected async leaveIfGone(groupId: number, action: Promise<boolean>): Promise<void> {
    if ((await action) && !this.left && this.id() === groupId && this.group() === null) await this.router.navigate(['/admin/groupes'], { replaceUrl: true });
  }

  /** La clé de traduction du refus de la dernière action sur ce groupe, `null` si elle n'a pas été refusée. */
  protected errorKeyOf(groupId: number): string | null {
    const failure = this.store.actionError();
    return failure?.groupId === groupId ? errorMessageKey(failure.error.code) : null;
  }
}
