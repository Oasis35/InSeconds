import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { STATS_PERIODS } from '../../../domain/stats';

/** Le choix de la période (7, 30 ou 90 jours) de Audience et de Jeu : trois boutons de 44 px, celui de la période lue est marqué (ambre : le choix du joueur). */
@Component({
  selector: 'app-stats-period',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex gap-2" role="group" [attr.aria-label]="'admin.stats.period' | translate">
      @for (days of periods(); track days) {
        <button type="button" class="min-h-11 px-4 rounded-(--radius-button) text-sm border touch-manipulation" [attr.data-testid]="'period-' + days"
          [attr.aria-pressed]="period() === days" (click)="periodSelected.emit(days)"
          [style.border-color]="period() === days ? 'var(--color-accent-3)' : 'var(--border-neutral)'"
          [style.color]="period() === days ? 'var(--color-accent-3)' : 'var(--text-light)'">
          {{ 'admin.stats.periodDays' | translate: { days } }}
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
