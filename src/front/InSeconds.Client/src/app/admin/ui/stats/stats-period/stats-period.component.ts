import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../../ui/button/button.component';
import { STATS_PERIODS } from '../../../domain/stats';

/** Le choix d'une période en jours (Audience, pages des modes ; 0 : « Tout ») : des boutons de 44 px, celui de la période lue est marqué (ambre : le choix du joueur). */
@Component({
  selector: 'app-stats-period',
  imports: [TranslatePipe, ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex gap-2" role="group" [attr.aria-label]="'admin.stats.period' | translate">
      @for (days of periods(); track days) {
        <button type="button" appButton size="sm" class="min-h-11! px-4" [variant]="period() === days ? 'accent' : 'neutral'"
          [attr.data-testid]="'period-' + days" [attr.aria-pressed]="period() === days" (click)="periodSelected.emit(days)">
          {{ (days === 0 ? 'admin.stats.periodAll' : 'admin.stats.periodDays') | translate: { days } }}
        </button>
      }
    </div>
  `,
})
export class StatsPeriodComponent {
  readonly period = input.required<number>();
  readonly periods = input<readonly number[]>(STATS_PERIODS);
  readonly periodSelected = output<number>();
}
