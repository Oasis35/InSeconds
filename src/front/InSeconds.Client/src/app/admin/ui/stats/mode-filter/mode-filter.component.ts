import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../../ui/button/button.component';
import { MODE_SECTIONS } from '../../../domain/admin-navigation';

/** Le choix d'un mode de jeu, ou de tous : des boutons de 44 px, celui du mode lu est marqué (ambre, comme la période). */
@Component({
  selector: 'app-mode-filter',
  imports: [TranslatePipe, ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-wrap gap-2" role="group" [attr.aria-label]="'admin.audience.mode' | translate">
      @for (choice of choices; track choice.mode) {
        <button type="button" appButton size="sm" class="min-h-11! px-2! sm:px-4!" [variant]="mode() === choice.mode ? 'accent' : 'neutral'"
          [attr.data-testid]="'mode-' + (choice.mode ?? 'all')" [attr.aria-pressed]="mode() === choice.mode" (click)="modeSelected.emit(choice.mode)">
          {{ choice.label | translate }}
        </button>
      }
    </div>
  `,
})
export class ModeFilterComponent {
  /** Le nom du mode lu, `null` pour tous. */
  readonly mode = input.required<string | null>();
  readonly modeSelected = output<string | null>();

  protected readonly choices: readonly { readonly mode: string | null; readonly label: string }[] = [
    { mode: null, label: 'admin.audience.allModes' },
    ...MODE_SECTIONS.map(({ mode, label }) => ({ mode, label })),
  ];
}
