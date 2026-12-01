import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PermissionDefinition } from '../../../domain/registered-player';

/** Le changement demandé sur un droit : la clé et le nouvel état de l'interrupteur. */
export interface PermissionChange {
  readonly key: string;
  readonly enabled: boolean;
}

/**
 * Les droits d'un compte, dans la zone dépliée de l'onglet Joueurs : un interrupteur par droit que l'écran sait donner (et par droit déjà
 * donné, pour qu'il puisse se retirer). Le composant n'appelle rien : il émet, la page décide (confirmation d'un droit sensible) et le store
 * n'affiche le nouvel état qu'une fois l'API d'accord.
 */
@Component({
  selector: 'app-player-permissions',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block', 'data-testid': 'player-permissions' },
  template: `
    @if (shown().length > 0) {
      <h3 class="text-sm font-semibold pb-1" style="color:var(--text-muted)">{{ 'admin.players.permissionsTitle' | translate }}</h3>
      <ul class="flex flex-col">
        @for (definition of shown(); track definition.key; let first = $first) {
          @let granted = grantedKeys().includes(definition.key);
          <li class="flex items-center justify-between gap-3 py-1" [style.border-top]="first ? '1px solid var(--border-subtle)' : null"
            style="border-bottom:1px solid var(--border-subtle)">
            <span class="min-w-0">
              <span class="block text-sm" style="color:var(--text-hi)">{{ 'admin.permissions.' + definition.key + '.label' | translate }}</span>
              <span class="block text-xs" style="color:var(--text-muted)">{{ 'admin.permissions.' + definition.key + '.description' | translate }}</span>
              @if (lockedKeys().includes(definition.key)) {
                <span data-testid="permission-locked" [id]="'permission-locked-' + definition.key" class="block text-xs" style="color:var(--text-muted)">{{ 'admin.players.permissionLocked' | translate }}</span>
              }
            </span>
            <button type="button" role="switch" data-testid="permission-switch" [attr.data-permission]="definition.key" [attr.aria-checked]="granted"
              [attr.aria-label]="'admin.permissions.' + definition.key + '.label' | translate"
              [attr.aria-describedby]="lockedKeys().includes(definition.key) ? 'permission-locked-' + definition.key : null" [disabled]="pendingKeys().includes(definition.key) || lockedKeys().includes(definition.key)"
              (click)="toggled.emit({ key: definition.key, enabled: !granted })"
              class="relative shrink-0 inline-flex min-h-11 min-w-11 items-center justify-center cursor-pointer disabled:cursor-not-allowed disabled:opacity-50">
              <span class="relative inline-flex h-5 w-9 items-center rounded-full transition-colors" [style.background]="granted ? 'var(--color-success)' : 'var(--border-strong)'">
                <span class="inline-block h-4 w-4 rounded-full transition-transform" style="background:var(--text-hi)" [style.transform]="granted ? 'translateX(18px)' : 'translateX(2px)'"></span>
              </span>
            </button>
          </li>
        }
      </ul>
    }
  `,
})
export class PlayerPermissionsComponent {
  /** Les droits que l'écran connaît. */
  readonly definitions = input.required<readonly PermissionDefinition[]>();
  /** Les clés des droits du compte. */
  readonly grantedKeys = input.required<readonly string[]>();
  /** Les clés dont l'API n'a pas encore répondu pour ce compte. */
  readonly pendingKeys = input<readonly string[]>([]);
  /** Les clés qu'on ne peut pas retirer à ce compte (il est le dernier à avoir le droit) : interrupteur éteint et dit pourquoi. */
  readonly lockedKeys = input<readonly string[]>([]);
  readonly toggled = output<PermissionChange>();

  /** Un droit que l'écran ne donne pas ne se montre que si le compte l'a (pour le retirer). */
  protected readonly shown = computed(() => this.definitions().filter(d => d.grantable || this.grantedKeys().includes(d.key)));
}
