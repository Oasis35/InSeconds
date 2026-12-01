import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

/** Le droit du rôle admin : montré par le badge « Admin », pas par une pastille. */
const ADMIN_PERMISSION = 'players.admin';

/**
 * Les droits d'un compte, en pastilles neutres (onglet Joueurs) : une couleur n'a qu'un sens, et un droit n'en est pas un (le violet est
 * celui du rôle admin). Rien pour un compte sans droit. Le droit admin n'a pas de pastille : son badge violet la remplace.
 */
@Component({
  selector: 'app-permission-chips',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex flex-wrap items-center gap-1.5', 'data-testid': 'permission-chips' },
  template: `
    @for (key of shown(); track key) {
      <span data-testid="permission-chip" class="text-xs px-2 py-0.5 rounded-full whitespace-nowrap"
        style="color:var(--text-body);border:1px solid var(--border-medium)">{{ 'admin.permissions.' + key + '.label' | translate }}</span>
    }
  `,
})
export class PermissionChipsComponent {
  /** Les clés des droits du compte. */
  readonly keys = input.required<readonly string[]>();

  protected readonly shown = computed(() => this.keys().filter(key => key !== ADMIN_PERMISSION));
}
