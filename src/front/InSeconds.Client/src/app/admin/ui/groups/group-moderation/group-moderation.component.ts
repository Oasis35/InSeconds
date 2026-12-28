import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal, untracked } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../../ui/button/button.component';
import { AdminGroup } from '../../../domain/admin-group';

/** Ce que la modération montre à la place de ses boutons : le champ du nouveau nom, ou la confirmation d'une action. */
type ModerationMode = 'idle' | 'rename' | 'reset' | 'delete';

/**
 * La carte « Modération » de la page d'un groupe : renommer, remettre le nom à zéro, supprimer. Remettre le nom à zéro et supprimer demandent encore une
 * confirmation sur place (jamais de fenêtre) ; passer à un autre groupe l'annule. Le composant n'appelle rien : il émet, et la modération se referme
 * quand l'attente de la page se termine sans erreur.
 */
@Component({
  selector: 'app-group-moderation',
  imports: [TranslatePipe, ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-w-0 flex-col gap-2 rounded-(--radius-card) border border-(--border-medium) bg-(--bg-surface) p-4', 'data-testid': 'group-moderation' },
  template: `
    <h2 class="text-sm font-semibold text-(--text-hi)">{{ 'admin.groups.moderationTitle' | translate }}</h2>
    @switch (mode()) {
      @case ('rename') {
        <form class="flex flex-wrap items-center gap-2" (submit)="$event.preventDefault(); submitRename()">
          <label [for]="'group-name-' + group().id" class="sr-only">{{ 'admin.groups.renameLabel' | translate }}</label>
          <input [id]="'group-name-' + group().id" type="text" #nameField [value]="draft()" (input)="draft.set(nameField.value)" maxlength="40"
            class="app-input flex-1 min-w-40" />
          <button type="submit" appButton variant="neutral" size="sm" class="min-h-11!" [disabled]="pending() || draft().trim().length === 0">{{ 'admin.groups.save' | translate }}</button>
          <button type="button" appButton variant="ghost" size="sm" class="min-h-11!" (click)="close()" [disabled]="pending()">{{ 'admin.groups.cancel' | translate }}</button>
        </form>
      }
      @case ('reset') {
        <div class="flex flex-wrap items-center gap-2">
          <span class="text-sm text-(--text-muted)">{{ 'admin.groups.resetConfirm' | translate }}</span>
          <button type="button" appButton variant="neutral" size="sm" class="min-h-11!" data-testid="confirm-reset" [disabled]="pending()" (click)="resetNameRequested.emit()">{{ 'admin.groups.resetYes' | translate }}</button>
          <button type="button" appButton variant="ghost" size="sm" class="min-h-11!" (click)="close()" [disabled]="pending()">{{ 'admin.groups.cancel' | translate }}</button>
        </div>
      }
      @case ('delete') {
        <div class="flex flex-wrap items-center gap-2">
          <span class="text-sm text-(--text-muted)">{{ 'admin.groups.deleteConfirm' | translate }}</span>
          <button type="button" appButton variant="danger" size="sm" class="min-h-11!" data-testid="confirm-delete" [disabled]="pending()" (click)="removeRequested.emit()">{{ 'admin.groups.deleteYes' | translate }}</button>
          <button type="button" appButton variant="ghost" size="sm" class="min-h-11!" (click)="close()" [disabled]="pending()">{{ 'admin.groups.cancel' | translate }}</button>
        </div>
      }
      @default {
        <div class="flex flex-wrap gap-2">
          <button type="button" appButton variant="neutral" size="sm" class="min-h-11!" data-testid="rename-group" (click)="open('rename')">{{ 'admin.groups.rename' | translate }}</button>
          <button type="button" appButton variant="neutral" size="sm" class="min-h-11!" data-testid="reset-group-name" (click)="open('reset')">{{ 'admin.groups.resetName' | translate }}</button>
          <button type="button" appButton variant="danger" size="sm" class="min-h-11!" data-testid="delete-group" (click)="open('delete')">{{ 'admin.groups.delete' | translate }}</button>
        </div>
      }
    }
    @if (errorKey(); as key) {
      @if (mode() !== 'idle') {
        <p class="text-sm text-(--text-error)" role="alert" data-testid="group-error">{{ key | translate }}</p>
      }
    }
  `,
})
export class GroupModerationComponent {
  readonly group = input.required<AdminGroup>();
  /** L'API n'a pas encore répondu à une action sur ce groupe. */
  readonly pending = input(false);
  /** La clé de traduction du refus de la dernière action sur ce groupe, sinon `null`. */
  readonly errorKey = input<string | null>(null);
  /** Le nom saisi (rogné par l'API). */
  readonly renamed = output<string>();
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
