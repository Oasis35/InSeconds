import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { DayFunnel, FunnelStepKey } from '../../../domain/day-view';

const STEP_COLORS: Record<FunnelStepKey, string> = {
  completed: 'var(--color-success)',
  abandoned: 'var(--color-warn)',
  unfinished: 'var(--text-faint)',
  pending: 'var(--text-muted)',
};

/**
 * L'entonnoir d'un jour, en CSS : les parties commencées (le dénominateur, écrit), puis chaque issue (terminées, abandonnées, inachevées, et
 * en cours pour un jour en direct) avec son nombre et sa part des commencées. Sans partie : « - », jamais « 0 % ».
 */
@Component({
  selector: 'app-day-funnel',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-2 w-full', 'data-testid': 'day-funnel' },
  template: `
    @let f = funnel();
    <p class="text-xs flex items-baseline justify-between gap-2" style="color:var(--text-muted)">
      <span>{{ 'admin.dashboard.funnel.started' | translate }}</span>
      <span class="text-base font-semibold tabular-nums" style="color:var(--text-hi)" data-testid="funnel-started">{{ f.started }}</span>
    </p>
    @if (f.started === 0) {
      <p class="text-xs" style="color:var(--text-muted)" data-testid="funnel-empty">{{ 'admin.dashboard.funnel.none' | translate }}</p>
    } @else {
      @for (step of f.steps; track step.key) {
        <div class="flex flex-col gap-1" [attr.data-testid]="'funnel-' + step.key">
          <p class="text-xs flex items-baseline justify-between gap-2">
            <span style="color:var(--text-light)">{{ 'admin.dashboard.funnel.' + step.key | translate }}</span>
            <span class="tabular-nums" style="color:var(--text-muted)">
              <span class="font-semibold" style="color:var(--text-hi)">{{ step.count }}</span>
              {{ 'admin.dashboard.funnel.of' | translate: { total: f.started } }} ·
              {{ step.percent === null ? '-' : step.percent + ' %' }}
            </span>
          </p>
          <div class="w-full rounded-full h-1.5" style="background:var(--bg-surface-2)" aria-hidden="true">
            <div class="h-1.5 rounded-full" [style.background]="colors[step.key]" [style.width.%]="step.percent ?? 0"></div>
          </div>
        </div>
      }
    }
  `,
})
export class DayFunnelComponent {
  readonly funnel = input.required<DayFunnel>();
  protected readonly colors = STEP_COLORS;
}
