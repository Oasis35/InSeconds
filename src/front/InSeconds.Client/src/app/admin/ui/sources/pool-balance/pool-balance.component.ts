import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PoolBalance, PoolBand, bandShape, poolShortfalls } from '../../../domain/sources';
import { AdminEmptyStateComponent } from '../../load-state/admin-empty-state.component';

/**
 * La répartition du pool par tranches d'années : une barre par tranche (sa part du pool), un trait pour la part visée, et l'ambre quand la tranche est
 * sous sa cible. À côté (sous les barres sur téléphone), l'écart à la cible en points des tranches qui manquent. Un pool vide (aucun morceau avec une année)
 * n'affiche que le texte.
 */
@Component({
  selector: 'app-pool-balance',
  imports: [AdminEmptyStateComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (pool().total === 0) {
      <app-admin-empty-state testId="balance-empty" messageKey="admin.sasSources.balance.empty" />
    } @else {
      <div class="flex flex-col gap-5 lg:grid lg:grid-cols-[1fr_17rem] lg:gap-8">
        <div>
          <ul class="flex flex-col gap-3" data-testid="balance-bands">
            @for (band of pool().bands; track $index) {
              <li class="grid items-center gap-x-3 gap-y-1.5 grid-cols-[1fr_auto] lg:grid-cols-[5.5rem_1fr_3rem]" data-testid="balance-band">
                <span class="text-sm" style="color:var(--text-hi)">{{ 'admin.sasSources.balance.band.' + shape(band) | translate: { from: band.from, to: band.to } }}</span>
                <span class="text-xs text-right lg:order-last" style="color:var(--text-muted)">{{ band.percent }} %</span>
                <span class="relative block h-3 rounded-full col-span-2 lg:col-span-1" style="background:var(--text-sep)" role="img"
                  [attr.aria-label]="'admin.sasSources.balance.aria' | translate: { percent: band.percent, target: band.targetPercent }">
                  <span class="absolute inset-y-0 left-0 rounded-full" [style.width.%]="width(band.percent)"
                    [style.background]="isLow(band) ? 'var(--color-accent-3)' : 'var(--wave-old)'" data-testid="balance-fill"></span>
                  <span class="absolute -inset-y-1 w-0.5" [style.left.%]="width(band.targetPercent)" style="background:var(--text-hi)" data-testid="balance-target"></span>
                </span>
              </li>
            }
          </ul>
          <p class="mt-3 text-xs" style="color:var(--text-muted)">{{ 'admin.sasSources.balance.legend' | translate }}</p>
        </div>
        <div class="lg:border-l lg:pl-8" style="border-color:var(--border-subtle)" data-testid="balance-gaps">
          <h3 class="m-0 text-xs font-normal" style="color:var(--text-muted)">{{ 'admin.sasSources.balance.gapTitle' | translate }}</h3>
          @if (shortfalls().length === 0) {
            <p class="mt-2 text-sm" style="color:var(--text-hi)" data-testid="balance-balanced">{{ 'admin.sasSources.balance.summaryOk' | translate }}</p>
          } @else {
            <ul class="mt-2 flex flex-col">
              @for (entry of shortfalls(); track $index) {
                <li class="flex items-center justify-between gap-3 py-2 text-sm" style="border-top:1px solid var(--text-sep)" data-testid="balance-gap">
                  <span style="color:var(--text-hi)">{{ 'admin.sasSources.balance.band.' + shape(entry.band) | translate: { from: entry.band.from, to: entry.band.to } }}</span>
                  <b class="font-semibold" style="color:var(--text-accent)">{{ 'admin.sasSources.balance.gap' | translate: { gap: entry.gap } }}</b>
                </li>
              }
            </ul>
            <p class="mt-3 text-xs" style="color:var(--text-muted)" data-testid="balance-hint">{{ 'admin.sasSources.balance.hint' | translate }}</p>
          }
        </div>
      </div>
    }
  `,
})
export class PoolBalanceComponent {
  readonly pool = input.required<PoolBalance>();

  protected readonly shortfalls = computed(() => poolShortfalls(this.pool()));

  protected shape(band: Pick<PoolBand, 'from' | 'to'>): string {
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
