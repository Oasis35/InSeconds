import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal, untracked } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../../ui/button/button.component';
import { AdminGroup, AdminGroupMember } from '../../../domain/admin-group';
import { GroupMembersComponent, MemberRemoval } from '../group-members/group-members.component';

/** Ce que la modération montre à la place de ses boutons : le champ du nouveau nom, ou la confirmation d'une action. */
type ModerationMode = 'idle' | 'rename' | 'reset' | 'delete';

/**
 * Le contenu de la feuille de détail d'un groupe (le contenant est `AdminDetailComponent`) : ce qu'on sait du groupe (créateur, création, membres),
 * la liste de ses membres (chacun peut être retiré, ou devenir créateur), puis la modération (renommer, remettre le nom à zéro, supprimer). Remettre
 * le nom à zéro et supprimer demandent encore une confirmation sur place (jamais de fenêtre) ; passer à un autre groupe l'annule. Le composant
 * n'appelle rien : il émet, et la modération se referme quand l'attente de la page se termine sans erreur. Jamais le code d'invitation.
 */
@Component({
  selector: 'app-group-detail',
  imports: [DatePipe, TranslatePipe, ButtonComponent, GroupMembersComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4', 'data-testid': 'group-detail' },
  template: `
    <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm" data-testid="group-facts">
      <dt style="color:var(--text-muted)">{{ 'admin.groups.colOwner' | translate }}</dt>
      <dd class="text-right truncate" style="color:var(--text-hi)">{{ group().ownerPseudo ?? '-' }}</dd>
      <dt style="color:var(--text-muted)">{{ 'admin.groups.colCreated' | translate }}</dt>
      <dd class="text-right tabular-nums" style="color:var(--text-hi)">{{ group().createdAt | date: 'dd/MM/yyyy' }}</dd>
      <dt style="color:var(--text-muted)">{{ 'admin.groups.colMembers' | translate }}</dt>
      <dd class="text-right tabular-nums" style="color:var(--text-hi)">{{ group().memberCount }}</dd>
    </dl>

    <app-group-members [members]="members()" [status]="membersStatus()" [pending]="pending()" [errorKey]="errorKey()"
      (memberOpened)="memberOpened.emit($event)" (ownerChanged)="ownerChanged.emit($event)" (removed)="memberRemoved.emit($event)" />

    <div class="flex flex-col gap-2" data-testid="group-moderation">
      <p class="text-xs font-medium" style="color:var(--text-muted)">{{ 'admin.groups.moderationTitle' | translate }}</p>
      @switch (mode()) {
        @case ('rename') {
          <form class="flex flex-wrap items-center gap-2" (submit)="$event.preventDefault(); submitRename()">
            <label [for]="'group-name-' + group().id" class="sr-only">{{ 'admin.groups.renameLabel' | translate }}</label>
            <input [id]="'group-name-' + group().id" type="text" #nameField [value]="draft()" (input)="draft.set(nameField.value)" maxlength="40"
              class="app-input flex-1 min-w-40" />
            <button type="submit" appButton variant="neutral" size="sm" [disabled]="pending() || draft().trim().length === 0">{{ 'admin.groups.save' | translate }}</button>
            <button type="button" appButton variant="ghost" size="sm" (click)="close()" [disabled]="pending()">{{ 'admin.groups.cancel' | translate }}</button>
          </form>
        }
        @case ('reset') {
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-sm" style="color:var(--text-muted)">{{ 'admin.groups.resetConfirm' | translate }}</span>
            <button type="button" appButton variant="neutral" size="sm" data-testid="confirm-reset" [disabled]="pending()" (click)="resetNameRequested.emit()">{{ 'admin.groups.resetYes' | translate }}</button>
            <button type="button" appButton variant="ghost" size="sm" (click)="close()" [disabled]="pending()">{{ 'admin.groups.cancel' | translate }}</button>
          </div>
        }
        @case ('delete') {
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-sm" style="color:var(--text-muted)">{{ 'admin.groups.deleteConfirm' | translate }}</span>
            <button type="button" appButton variant="danger" size="sm" data-testid="confirm-delete" [disabled]="pending()" (click)="removeRequested.emit()">{{ 'admin.groups.deleteYes' | translate }}</button>
            <button type="button" appButton variant="ghost" size="sm" (click)="close()" [disabled]="pending()">{{ 'admin.groups.cancel' | translate }}</button>
          </div>
        }
        @default {
          <div class="flex flex-col gap-2">
            <button type="button" appButton variant="neutral" [block]="true" data-testid="rename-group" (click)="open('rename')">{{ 'admin.groups.rename' | translate }}</button>
            <button type="button" appButton variant="neutral" [block]="true" data-testid="reset-group-name" (click)="open('reset')">{{ 'admin.groups.resetName' | translate }}</button>
            <button type="button" appButton variant="danger" [block]="true" data-testid="delete-group" (click)="open('delete')">{{ 'admin.groups.delete' | translate }}</button>
          </div>
        }
      }
      @if (errorKey(); as key) {
        @if (mode() !== 'idle') {
          <p class="text-sm" role="alert" data-testid="group-error" style="color:var(--text-error)">{{ key | translate }}</p>
        }
      }
    </div>
  `,
})
export class GroupDetailComponent {
  readonly group = input.required<AdminGroup>();
  /** Les membres déjà lus, ou `null` si aucune lecture n'a encore abouti. */
  readonly members = input<readonly AdminGroupMember[] | null>(null);
  readonly membersStatus = input<'idle' | 'loading' | 'error'>('loading');
  /** L'API n'a pas encore répondu à une action sur ce groupe. */
  readonly pending = input(false);
  /** La clé de traduction du refus de la dernière action sur ce groupe, sinon `null`. */
  readonly errorKey = input<string | null>(null);
  /** Le nom saisi (rogné par l'API). */
  readonly renamed = output<string>();
  /** Un membre ouvre sa fiche (son pseudo). */
  readonly memberOpened = output<string>();
  /** Le pseudo du membre à qui l'admin confie le groupe. */
  readonly ownerChanged = output<string>();
  /** Un membre retiré, avec le successeur désigné s'il était créateur. */
  readonly memberRemoved = output<MemberRemoval>();
  readonly resetNameRequested = output();
  readonly removeRequested = output();

  protected readonly mode = signal<ModerationMode>('idle');
  protected readonly draft = signal('');
  private readonly groupId = computed(() => this.group().id);

  constructor() {
    // La modération se referme quand l'attente se termine sans refus ; avec un refus, elle reste ouverte pour corriger ou renoncer.
    let wasPending = false;
    effect(() => {
      const pending = this.pending();
      const failed = this.errorKey() !== null;
      untracked(() => {
        if (wasPending && !pending && !failed) this.close();
        wasPending = pending;
      });
    });
    // Passer à un autre groupe annule une confirmation en cours : jamais un « Supprimer pour de bon » déjà armé pour le groupe d'à côté.
    effect(() => {
      this.groupId();
      untracked(() => this.close());
    });
  }

  protected open(mode: ModerationMode): void {
    this.draft.set(this.group().name);
    this.mode.set(mode);
  }

  protected close(): void {
    this.mode.set('idle');
  }

  protected submitRename(): void {
    const name = this.draft().trim();
    if (name.length > 0 && !this.pending()) this.renamed.emit(name);
  }
}
