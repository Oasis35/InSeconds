import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { PoolShortfall, bandShape } from '../../../domain/sources';

/**
 * Le fil en tête de l'écran « Sources » : les sources qui alimentent le sas, ce qui attend d'être validé, le pool et ce qui y manque. Quatre cartes de chiffres ;
 * l'ambre dit ce qui demande un geste (des morceaux à valider, une tranche sous sa cible), jamais un décor.
 */
@Component({
  selector: 'app-sources-flow',
  imports: [DatePipe, RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="grid grid-cols-2 gap-2 lg:flex lg:items-stretch lg:gap-3">
      <div class="flex flex-col gap-0.5 flex-1 min-w-0 px-3.5 py-3 rounded-(--radius-card)" style="background:var(--bg-surface);border:1px solid var(--border-subtle)" data-testid="flow-sources">
        <span class="text-xs" style="color:var(--text-muted)">{{ 'admin.sasSources.flow.sources' | translate }}</span>
        <b class="text-[1.375rem] leading-tight font-semibold font-(family-name:--font-display)" style="color:var(--text-hi)" data-testid="flow-sources-value">{{ 'admin.sasSources.flow.sourcesValue' | translate: { active: active(), total: total() } }}</b>
        <span class="text-xs" style="color:var(--text-muted)" data-testid="flow-sources-sub">
          @if (lastPass(); as date) {
            {{ 'admin.sasSources.flow.lastPass' | translate: { date: (date | date: 'dd/MM') } }}
          } @else {
            {{ 'admin.sasSources.flow.noPass' | translate }}
          }
        </span>
      </div>
      <span class="hidden lg:block self-center" style="color:var(--text-faint)" aria-hidden="true">→</span>
      <div class="flex flex-col gap-0.5 flex-1 min-w-0 px-3.5 py-3 rounded-(--radius-card)" [style.border-color]="(toValidate() ?? 0) > 0 ? 'var(--color-accent-3)' : 'var(--border-subtle)'" style="background:var(--bg-surface);border:1px solid var(--border-subtle)" data-testid="flow-validate">
        <span class="text-xs" style="color:var(--text-muted)">{{ 'admin.sasSources.flow.validate' | translate }}</span>
        <b class="text-[1.375rem] leading-tight font-semibold font-(family-name:--font-display)" [style.color]="(toValidate() ?? 0) > 0 ? 'var(--text-accent)' : null" data-testid="flow-validate-value">{{ toValidate() ?? '-' }}</b>
        <a routerLink="/admin/a-valider" class="text-xs underline min-h-11 lg:min-h-0 inline-flex items-center" style="color:var(--text-hi)" data-testid="flow-validate-link">{{ 'admin.sasSources.flow.openSas' | translate }}</a>
      </div>
      <span class="hidden lg:block self-center" style="color:var(--text-faint)" aria-hidden="true">→</span>
      <div class="flex flex-col gap-0.5 flex-1 min-w-0 px-3.5 py-3 rounded-(--radius-card)" style="background:var(--bg-surface);border:1px solid var(--border-subtle)" data-testid="flow-pool">
        <span class="text-xs" style="color:var(--text-muted)">{{ 'admin.sasSources.flow.pool' | translate }}</span>
        <b class="text-[1.375rem] leading-tight font-semibold font-(family-name:--font-display)" style="color:var(--text-hi)" data-testid="flow-pool-value">{{ poolTotal() }}</b>
        <span class="text-xs" style="color:var(--text-muted)">{{ 'admin.sasSources.flow.poolSub' | translate }}</span>
      </div>
      <span class="hidden lg:block self-center" style="color:var(--text-faint)" aria-hidden="true">→</span>
      <div class="flex flex-col gap-0.5 flex-1 min-w-0 px-3.5 py-3 rounded-(--radius-card)" [style.border-color]="worst() !== null ? 'var(--color-accent-3)' : 'var(--border-subtle)'" style="background:var(--bg-surface);border:1px solid var(--border-subtle)" data-testid="flow-missing">
        <span class="text-xs" style="color:var(--text-muted)">{{ 'admin.sasSources.flow.missing' | translate }}</span>
        @if (worst(); as worst) {
          <b class="text-[1.375rem] leading-tight font-semibold font-(family-name:--font-display)" style="color:var(--text-accent)" data-testid="flow-missing-value">{{ 'admin.sasSources.balance.band.' + bandShapeKey() | translate: { from: worst.band.from, to: worst.band.to } }}</b>
          <span class="text-xs" style="color:var(--text-muted)" data-testid="flow-missing-sub">{{ 'admin.sasSources.flow.missingSub' | translate: { gap: worst.gap } }}</span>
        } @else {
          <b class="text-[1.375rem] leading-tight font-semibold font-(family-name:--font-display)" style="color:var(--text-hi)" data-testid="flow-missing-value">{{ 'admin.sasSources.flow.balanced' | translate }}</b>
          <span class="text-xs" style="color:var(--text-muted)" data-testid="flow-missing-sub">{{ 'admin.sasSources.flow.balancedSub' | translate }}</span>
        }
      </div>
    </div>
  `,
})
export class SourcesFlowComponent {
  /** Les sources ouvertes, sur celles que l'écran montre. */
  readonly active = input.required<number>();
  readonly total = input.required<number>();
  /** La date du dernier passage des suggestions Deezer ; `null` : jamais passé. */
  readonly lastPass = input<Date | null>(null);
  /** Les candidats du sas, lus par la coque ; `null` tant que le nombre n'est pas connu. */
  readonly toValidate = input<number | null>(null);
  /** Les morceaux actifs avec une année. */
  readonly poolTotal = input.required<number>();
  /** La tranche la plus en retard sur sa cible ; `null` : pool équilibré. */
  readonly worst = input<PoolShortfall | null>(null);

  /** La forme de la tranche qui manque, pour la dire par les mêmes clés que la liste des écarts. */
  protected readonly bandShapeKey = computed(() => {
    const worst = this.worst();
    return worst ? bandShape(worst.band) : '';
  });
}
