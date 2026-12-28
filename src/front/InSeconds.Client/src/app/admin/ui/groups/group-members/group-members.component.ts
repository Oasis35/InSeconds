import { DatePipe } from '@angular/common';
import { ButtonComponent } from '../../../../ui/button/button.component';
import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal, untracked } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AdminGroupMember } from '../../../domain/admin-group';

/** Ce que l'admin a demandé sur un membre, en attente de sa confirmation : confier le groupe à ce membre, ou le retirer. */
interface MemberAction {
  kind: 'owner' | 'remove';
  pseudo: string;
}

/** Un retrait confirmé : le membre, et le successeur désigné quand ce membre est le créateur et que d'autres restent. */
export interface MemberRemoval {
  pseudo: string;
  successor: string | null;
}

/**
 * La carte « Membres » de la page d'un groupe. À l'étroit, le pseudo et la date tiennent la première ligne, les boutons la seconde ; au large (selon
 * la carte, pas l'écran), tout tient sur une ligne. Pour chaque membre : pseudo, créateur ou non, date d'adhésion,
 * « Désigner créateur » et « Retirer », chacun avec sa confirmation sur place. Retirer le créateur oblige à désigner qui le devient (le changement
 * et le retrait partent ensemble) ; retirer le seul membre supprime le groupe, et la confirmation le dit. Le composant n'appelle rien : il émet, et
 * ferme la confirmation quand l'attente de la page se termine sans refus. Les membres déjà lus restent affichés pendant une relecture ou si
 * celle-ci échoue ; sans eux, l'état de chargement ou d'erreur prend leur place.
 */
@Component({
  selector: 'app-group-members',
  imports: [ButtonComponent, DatePipe, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: '@container flex min-w-0 flex-col gap-2 rounded-(--radius-card) border border-(--border-medium) bg-(--bg-surface) p-4', 'data-testid': 'group-members' },
  template: `
    <h2 class="text-sm font-semibold text-(--text-hi)">{{ 'admin.groups.colMembers' | translate }}@if (members(); as list) {<span class="font-normal tabular-nums text-(--text-muted)" data-testid="members-count"> · {{ list.length }}</span>}</h2>
    @if (members(); as list) {
      @if (list.length === 0) {
        <p class="text-xs text-(--text-muted)">{{ 'admin.groups.membersEmpty' | translate }}</p>
      } @else {
        <ul class="flex flex-col text-sm">
          @for (member of list; track $index) {
            <li data-testid="group-member" class="flex flex-col gap-x-3 gap-y-1 py-2 @xl:flex-row @xl:flex-wrap @xl:items-center" style="border-top:1px solid var(--border-subtle)">
              <div class="flex min-w-0 items-center gap-3 @xl:flex-1" data-testid="member-identity">
                @if (member.pseudo; as name) {
                  <button type="button" data-testid="member-open" (click)="memberOpened.emit(name)" [attr.aria-label]="'admin.groups.openPlayer' | translate: { pseudo: name }"
                    class="flex-1 min-w-0 min-h-11 lg:min-h-0 truncate text-left underline decoration-dotted underline-offset-2 text-(--text-hi)">{{ name }}</button>
                } @else {
                  <span class="flex-1 min-w-0 truncate text-(--text-hi)">-</span>
                }
                @if (member.isOwner) {
                  <span class="shrink-0 text-xs text-(--text-muted)">{{ 'admin.groups.owner' | translate }}</span>
                }
                <span class="shrink-0 text-xs tabular-nums text-(--text-muted)">{{ member.joinedAt | date: 'dd/MM/yyyy' }}</span>
              </div>
              @if (member.pseudo; as pseudo) {
                @if (action()?.pseudo !== pseudo) {
                  <span class="flex flex-wrap items-center gap-1 sm:gap-2">
                    @if (!member.isOwner) {
                      <button type="button" appButton variant="neutral" size="sm" class="max-lg:min-h-11!" data-testid="member-make-owner" (click)="ask('owner', pseudo)">{{ 'admin.groups.makeOwner' | translate }}</button>
                    }
                    <button type="button" appButton variant="neutral" size="sm" class="max-lg:min-h-11!" data-testid="member-remove" (click)="ask('remove', pseudo)">{{ 'admin.groups.removeMember' | translate }}</button>
                  </span>
                }
                @if (action(); as current) {
                  @if (current.pseudo === pseudo) {
                    <div class="basis-full flex flex-col gap-2 pb-1" data-testid="member-confirm">
                      @if (current.kind === 'owner') {
                        <p class="text-sm text-(--text-muted)">
                          {{ 'admin.groups.makeOwnerWarning' | translate: { pseudo: pseudo, owner: ownerPseudo() ?? '-' } }}
                        </p>
                        <div class="flex flex-wrap items-center gap-2">
                          <button type="button" appButton variant="neutral" size="sm" class="max-lg:min-h-11!" data-testid="confirm-make-owner" [disabled]="pending()" (click)="ownerChanged.emit(pseudo)">{{ 'admin.groups.makeOwnerYes' | translate }}</button>
                          <button type="button" appButton variant="ghost" size="sm" class="max-lg:min-h-11!" (click)="cancel()" [disabled]="pending()">{{ 'admin.groups.cancel' | translate }}</button>
                        </div>
                      } @else if (member.isOwner && others().length > 0) {
                        <p class="text-sm text-(--text-muted)">{{ 'admin.groups.removeOwnerWarning' | translate: { pseudo: pseudo } }}</p>
                        <div class="flex flex-wrap items-center gap-2">
                          <label [for]="'successor-' + $index" class="sr-only">{{ 'admin.groups.successorLabel' | translate }}</label>
                          <select [id]="'successor-' + $index" data-testid="successor-select" #pick [value]="successor()" (change)="successor.set(pick.value)"
                            class="app-input w-auto">
                            <option value="">{{ 'admin.groups.successorPlaceholder' | translate }}</option>
                            @for (other of others(); track other) {
                              <option [value]="other">{{ other }}</option>
                            }
                          </select>
                          <button type="button" appButton variant="danger" size="sm" class="max-lg:min-h-11!" data-testid="confirm-remove-owner" [disabled]="pending() || successor() === ''" (click)="removed.emit({ pseudo: pseudo, successor: successor() })">{{ 'admin.groups.removeOwnerYes' | translate }}</button>
                          <button type="button" appButton variant="ghost" size="sm" class="max-lg:min-h-11!" (click)="cancel()" [disabled]="pending()">{{ 'admin.groups.cancel' | translate }}</button>
                        </div>
                      } @else {
                        <p class="text-sm text-(--text-muted)">
                          {{ (list.length === 1 ? 'admin.groups.removeLastWarning' : 'admin.groups.removeMemberConfirm') | translate: { pseudo: pseudo } }}
                        </p>
                        <div class="flex flex-wrap items-center gap-2">
                          <button type="button" appButton variant="danger" size="sm" class="max-lg:min-h-11!" data-testid="confirm-remove-member" [disabled]="pending()" (click)="removed.emit({ pseudo: pseudo, successor: null })">{{ (list.length === 1 ? 'admin.groups.removeLastYes' : 'admin.groups.removeMemberYes') | translate }}</button>
                          <button type="button" appButton variant="ghost" size="sm" class="max-lg:min-h-11!" (click)="cancel()" [disabled]="pending()">{{ 'admin.groups.cancel' | translate }}</button>
                        </div>
                      }
                      @if (errorKey(); as key) {
                        <p class="text-sm text-(--text-error)" role="alert" data-testid="member-error">{{ key | translate }}</p>
                      }
                    </div>
                  }
                }
              }
            </li>
          }
        </ul>
      }
    } @else if (status() === 'error') {
      <p class="text-xs text-(--text-error)" role="alert">{{ 'admin.groups.membersError' | translate }}</p>
    } @else {
      <p class="text-xs text-(--text-muted)">{{ 'admin.groups.membersLoading' | translate }}</p>
    }
  `,
})
export class GroupMembersComponent {
  /** Les membres déjà lus, ou `null` si aucune lecture n'a encore abouti. */
  readonly members = input<readonly AdminGroupMember[] | null>(null);
  /** Le groupe affiché : en changer annule une confirmation en cours. */
  readonly groupId = input<number | null>(null);
  readonly status = input<'idle' | 'loading' | 'error'>('loading');
  /** L'API n'a pas encore répondu à une action sur un membre de ce groupe. */
  readonly pending = input(false);
  /** La clé de traduction du refus de la dernière action sur ce groupe, sinon `null`. */
  readonly errorKey = input<string | null>(null);
  /** Ouvre la fiche du joueur de ce pseudo (page Joueurs). */
  readonly memberOpened = output<string>();
  /** Le pseudo du membre à qui l'admin confie le groupe. */
  readonly ownerChanged = output<string>();
  readonly removed = output<MemberRemoval>();

  protected readonly action = signal<MemberAction | null>(null);
  protected readonly successor = signal('');

  protected readonly ownerPseudo = computed(() => this.members()?.find(m => m.isOwner)?.pseudo ?? null);

  /** Les pseudos des autres membres : à qui le groupe peut passer quand on retire le créateur. */
  protected readonly others = computed(() => {
    const current = this.action();
    return (this.members() ?? []).flatMap(m => (m.pseudo !== null && m.pseudo !== current?.pseudo ? [m.pseudo] : []));
  });

  constructor() {
    // La confirmation se ferme quand l'attente se termine sans refus ; avec un refus, elle reste ouverte pour corriger ou renoncer.
    let wasPending = false;
    effect(() => {
      const pending = this.pending();
      const failed = this.errorKey() !== null;
      untracked(() => {
        if (wasPending && !pending && !failed) this.cancel();
        wasPending = pending;
      });
    });
    effect(() => {
      this.groupId();
      untracked(() => this.cancel());
    });
  }

  protected ask(kind: MemberAction['kind'], pseudo: string): void {
    this.successor.set('');
    this.action.set({ kind, pseudo });
  }

  protected cancel(): void {
    this.action.set(null);
    this.successor.set('');
  }
}
