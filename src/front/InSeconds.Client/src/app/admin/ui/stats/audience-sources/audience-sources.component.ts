import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AudienceSource, returnedOrNull } from '../../../domain/stats';

/**
 * « D'où viennent les nouveaux » : une ligne par source, en personnes (sur de si petits nombres, un pourcentage tromperait) : arrivés,
 * revenus le lendemain, revenus une semaine après. « - » tant que personne n'a eu le temps de revenir.
 */
@Component({
  selector: 'app-audience-sources',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (sources().length > 0) {
      <table class="w-full text-sm" data-testid="sources-table">
        <thead class="text-xs text-(--text-muted)">
          <tr>
            <th scope="col" class="pb-1 text-left font-normal align-bottom">{{ 'admin.audience.colSource' | translate }}</th>
            <th scope="col" class="pb-1 pl-2 text-right font-normal align-bottom">{{ 'admin.audience.colArrived' | translate }}</th>
            <th scope="col" class="pb-1 pl-2 text-right font-normal align-bottom">{{ 'admin.audience.colDay1' | translate }}</th>
            @if (showDay7()) {
              <th scope="col" class="pb-1 pl-2 text-right font-normal align-bottom">{{ 'admin.audience.colDay7' | translate }}</th>
            }
          </tr>
        </thead>
        <tbody>
          @for (source of sources(); track source.key) {
            <tr class="border-t" style="border-color:var(--text-sep)" data-testid="source-row">
              <th scope="row" class="py-2 text-left font-normal text-(--text-hi)">{{ 'admin.sources.' + source.key | translate }}</th>
              <td class="py-2 pl-2 text-right tabular-nums text-(--text-hi)">{{ source.arrived }}</td>
              <td class="py-2 pl-2 text-right tabular-nums">{{ returned(source.day1Returned, source.day1Eligible) ?? '-' }}</td>
              @if (showDay7()) {
                <td class="py-2 pl-2 text-right tabular-nums">{{ returned(source.day7Returned, source.day7Eligible) ?? '-' }}</td>
              }
            </tr>
          }
        </tbody>
      </table>
    } @else {
      <p class="text-xs text-(--text-muted)" data-testid="sources-empty">{{ (everyArrival() ? 'admin.audience.noArrival' : 'admin.audience.noArrivalMode') | translate }}</p>
    }
  `,
})
export class AudienceSourcesComponent {
  readonly sources = input.required<readonly AudienceSource[]>();
  /** Sur 7 jours, aucun arrivé de la période n'a encore une semaine : la colonne serait vide, elle se retire. */
  readonly showDay7 = input(true);

  /** `false` : le mode lu ne compte que les nouveaux qui y ont joué le jour de leur arrivée. */
  readonly everyArrival = input(true);

  protected readonly returned = returnedOrNull;
}
