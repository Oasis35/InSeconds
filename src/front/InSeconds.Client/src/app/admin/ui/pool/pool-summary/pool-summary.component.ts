import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PoolHeadcounts } from '../../../domain/pool-headcounts';

/**
 * La tuile des effectifs du pool : combien de morceaux sont **jouables** et combien sont **tirables demain**, chacun avec sa définition
 * en toutes lettres. C'est le seul endroit qui définit ces deux mots (les règles sont dans `domain/pool-headcounts.ts`) : ailleurs, les
 * écrans disent « jouable » ou « tirable » sans les redéfinir. Le total et les compteurs-filtres (désactivés, sans extrait) restent dans
 * la barre d'outils.
 */
@Component({
  selector: 'app-pool-summary',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="rounded-(--radius-card) p-3 flex flex-col gap-3" style="background:var(--bg-surface);border:1px solid var(--border-medium)"
      [attr.aria-label]="'admin.pool.summary.label' | translate" data-testid="pool-summary">
      <dl class="grid grid-cols-2 gap-3">
        <div class="flex flex-col gap-0.5 min-w-0">
          <dt class="text-xs" style="color:var(--text-light)">{{ 'admin.pool.summary.playable' | translate }}</dt>
          <dd class="text-2xl tabular-nums" style="color:var(--text-hi)" data-testid="summary-playable">{{ headcounts().playable }}</dd>
          <dd class="text-xs" style="color:var(--text-muted)">{{ 'admin.pool.summary.playableDefinition' | translate }}</dd>
        </div>
        <div class="flex flex-col gap-0.5 min-w-0">
          <dt class="text-xs" style="color:var(--text-light)">{{ 'admin.pool.summary.drawable' | translate }}</dt>
          <dd class="text-2xl tabular-nums" style="color:var(--text-hi)" data-testid="summary-drawable">{{ headcounts().drawableTomorrow }}</dd>
          <dd class="text-xs" style="color:var(--text-muted)">{{ 'admin.pool.summary.drawableDefinition' | translate }}</dd>
        </div>
      </dl>
    </section>
  `,
})
export class PoolSummaryComponent {
  readonly headcounts = input.required<PoolHeadcounts>();
}
