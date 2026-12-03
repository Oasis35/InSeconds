import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PoolBalance, PoolBand, bandShape } from '../../../domain/sources';
import { AdminEmptyStateComponent } from '../../load-state/admin-empty-state.component';

/**
 * La répartition du pool par tranches d'années : une barre par tranche (sa part du pool), un trait pour la part visée, et l'ambre quand la tranche est
 * sous sa cible. Un pool vide (aucun morceau avec une année) n'affiche que le texte.
 */
@Component({
  selector: 'app-pool-balance',
  imports: [AdminEmptyStateComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (pool().total === 0) {
      <app-admin-empty-state testId="balance-empty" messageKey="admin.sasSources.balance.empty" />
    } @else {
      <ul class="flex flex-col gap-3" data-testid="balance-bands">
        @for (band of pool().bands; track $index) {
          <li class="grid items-center gap-x-3" style="grid-template-columns:5.5rem 1fr 3rem" data-testid="balance-band">
            <span class="text-sm" style="color:var(--text-hi)">{{ 'admin.sasSources.balance.band.' + shape(band) | translate: { from: band.from, to: band.to } }}</span>
            <span class="relative block h-3 rounded-full" style="background:var(--text-sep)" role="img"
              [attr.aria-label]="'admin.sasSources.balance.aria' | translate: { percent: band.percent, target: band.targetPercent }">
              <span class="absolute inset-y-0 left-0 rounded-full" [style.width.%]="width(band.percent)"
                [style.background]="isLow(band) ? 'var(--color-accent-3)' : 'var(--wave-old)'" data-testid="balance-fill"></span>
              <span class="absolute -inset-y-1 w-0.5" [style.left.%]="width(band.targetPercent)" style="background:var(--text-hi)" data-testid="balance-target"></span>
            </span>
            <span class="text-xs text-right" style="color:var(--text-muted)">{{ band.percent }} %</span>
          </li>
        }
      </ul>
      <p class="mt-3 text-xs" style="color:var(--text-muted)">{{ 'admin.sasSources.balance.legend' | translate }}</p>
    }
  `,
})
export class PoolBalanceComponent {
  readonly pool = input.required<PoolBalance>();

  protected shape(band: PoolBand): string {
    return bandShape(band);
  }

  /** La largeur d'une barre : la part en %, bornée. La cible la plus haute possible (100 %) reste lisible. */
  protected width(percent: number): number {
    return Math.min(100, Math.max(0, percent));
  }

  protected isLow(band: PoolBand): boolean {
    return band.percent < band.targetPercent;
  }
}
