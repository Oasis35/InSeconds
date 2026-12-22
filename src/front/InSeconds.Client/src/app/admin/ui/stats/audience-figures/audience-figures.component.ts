import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AudienceFigures, gapWith } from '../../../domain/stats';

/**
 * Les trois chiffres de la page Audience : combien de joueurs viennent chaque jour, combien sont des habitués, combien de nouveaux sont
 * restés. Sous les deux premiers, l'écart avec la période d'avant ; sous le troisième, ce qu'elle valait (« 3 sur 40 ») : deux effectifs
 * différents ne se soustraient pas. Rien sans période d'avant. Les définitions sont écrites, jamais en infobulle (invisible au toucher).
 */
@Component({
  selector: 'app-audience-figures',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rounded-(--radius-card) p-4 flex flex-col gap-3" style="background:var(--bg-surface)" data-testid="audience-figures">
      <div class="grid grid-cols-3 gap-3">
        @for (tile of tiles(); track tile.id) {
          <div class="flex flex-col gap-0.5 min-w-0" [attr.data-testid]="'figure-' + tile.id">
            <p class="text-2xl font-bold leading-tight tabular-nums" style="color:var(--text-hi)">{{ tile.value }}</p>
            <p class="text-xs" style="color:var(--text-light)">{{ tile.labelKey | translate: tile.params }}</p>
            @if (tile.beforeKey) {
              <p class="text-xs tabular-nums" style="color:var(--text-muted)" data-testid="figure-before">{{ tile.beforeKey | translate: tile.beforeParams }}</p>
            }
          </div>
        }
      </div>
      <p class="text-xs" style="color:var(--text-muted)" data-testid="figure-definitions">{{ 'admin.audience.definitions' | translate }}@if (previous()) { {{ 'admin.audience.beforeDefinition' | translate }} }</p>
    </div>
  `,
})
export class AudienceFiguresComponent {
  readonly current = input.required<AudienceFigures>();
  /** La période d'avant ; `null` : pas de comparaison. */
  readonly previous = input<AudienceFigures | null>(null);
  readonly lang = input('fr');

  protected readonly tiles = computed(() => {
    const now = this.current();
    const before = this.previous();
    const gap = (current: number, previous: number | undefined) => {
      const value = gapWith(current, previous);
      if (value === null) return { beforeKey: null, beforeParams: {} };
      return value === 0
        ? { beforeKey: 'admin.audience.gapNone', beforeParams: {} }
        : { beforeKey: 'admin.audience.gap', beforeParams: { gap: this.format(value, 'exceptZero') } };
    };
    return [
      { id: 'per-day', value: this.format(now.playersPerDay), labelKey: 'admin.audience.perDay', params: {}, ...gap(now.playersPerDay, before?.playersPerDay) },
      { id: 'regulars', value: this.format(now.regulars), labelKey: 'admin.audience.regulars', params: {}, ...gap(now.regulars, before?.regulars) },
      {
        id: 'stayed', value: this.format(now.stayed), labelKey: 'admin.audience.stayed', params: { total: this.format(now.stayedEligible) },
        beforeKey: before ? 'admin.audience.stayedBefore' : null,
        beforeParams: before ? { stayed: this.format(before.stayed), total: this.format(before.stayedEligible) } : {},
      },
    ];
  });

  private format(value: number, signDisplay: 'auto' | 'exceptZero' = 'auto'): string {
    return new Intl.NumberFormat(this.lang(), { maximumFractionDigits: 1, signDisplay }).format(value);
  }
}
