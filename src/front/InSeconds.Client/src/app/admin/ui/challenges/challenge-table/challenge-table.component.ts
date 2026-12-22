import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ChallengeStats, accountPlayerCount, formatDay, guestPlayerCount } from '../../../domain/challenge';

/**
 * Les défis du mois en tableau (page Historique) : date, joueurs (tous ceux qui ont commencé), dont comptes et invités (PC seulement), parties
 * terminées, abandonnées (clic sur « Abandonner ») et inachevées (laissées en cours sur un défi passé), médiane (violet : les autres
 * joueurs). Une ligne se choisit au toucher, au clic ou au clavier : la page ouvre alors Jour sur ce jour.
 */
@Component({
  selector: 'app-challenge-table',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <table class="w-full text-sm" data-testid="challenge-table">
      <thead>
        <tr class="text-left text-xs" style="color:var(--text-muted);border-bottom:1px solid var(--border-medium)">
          <th class="py-2 pr-1.5 font-medium">{{ 'admin.challenges.colDate' | translate }}</th>
          <th class="py-2 px-1.5 text-right font-medium">{{ 'admin.challenges.colPlayers' | translate }}</th>
          <th class="py-2 px-2 text-right font-medium hidden lg:table-cell">{{ 'admin.challenges.colAccounts' | translate }}</th>
          <th class="py-2 px-2 text-right font-medium hidden lg:table-cell">{{ 'admin.challenges.colGuests' | translate }}</th>
          <th class="py-2 px-1.5 text-right font-medium" [attr.aria-label]="'admin.challenges.colCompleted' | translate">
            <span class="lg:hidden" aria-hidden="true">{{ 'admin.challenges.colCompletedShort' | translate }}</span>
            <span class="hidden lg:inline">{{ 'admin.challenges.colCompleted' | translate }}</span>
          </th>
          <th class="py-2 px-1.5 text-right font-medium" [attr.aria-label]="'admin.challenges.colAbandoned' | translate">
            <span class="lg:hidden" aria-hidden="true">{{ 'admin.challenges.colAbandonedShort' | translate }}</span>
            <span class="hidden lg:inline">{{ 'admin.challenges.colAbandoned' | translate }}</span>
          </th>
          <th class="py-2 px-1.5 text-right font-medium" [attr.aria-label]="'admin.challenges.colExpired' | translate">
            <span class="lg:hidden" aria-hidden="true">{{ 'admin.challenges.colExpiredShort' | translate }}</span>
            <span class="hidden lg:inline">{{ 'admin.challenges.colExpired' | translate }}</span>
          </th>
          <th class="py-2 pl-1.5 text-right font-medium">{{ 'admin.challenges.colMedian' | translate }}</th>
        </tr>
      </thead>
      <tbody>
        @for (c of challenges(); track c.id) {
          @let selected = selectedId() === c.id;
          <tr (click)="selectChallenge.emit(c.id)" class="cursor-pointer hover:bg-(--bg-inactive)" data-testid="challenge-table-row"
            style="border-bottom:1px solid var(--border-subtle)" [style.background]="selected ? 'var(--bg-inactive)' : null"
            [attr.aria-selected]="selected">
            <td class="pr-1.5">
              <button type="button" class="min-h-11 font-mono text-left touch-manipulation" [style.color]="selected ? 'var(--text-hi)' : 'var(--text-body)'"
                (click)="$event.stopPropagation(); selectChallenge.emit(c.id)">{{ day(c.date) }}</button>
            </td>
            <td class="py-2 px-1.5 text-right tabular-nums" style="color:var(--text-hi)">{{ c.players.length }}</td>
            <td class="py-2 px-2 text-right tabular-nums hidden lg:table-cell" style="color:var(--text-body)">{{ accounts(c) }}</td>
            <td class="py-2 px-2 text-right tabular-nums hidden lg:table-cell" style="color:var(--text-body)">{{ guests(c) }}</td>
            <td class="py-2 px-1.5 text-right tabular-nums" style="color:var(--text-body)">{{ c.playerCount }}</td>
            <td class="py-2 px-1.5 text-right tabular-nums" [style.color]="c.abandonedCount > 0 ? 'var(--color-warn)' : 'var(--text-faint)'">{{ c.abandonedCount }}</td>
            <td class="py-2 px-1.5 text-right tabular-nums" [style.color]="c.expiredCount > 0 ? 'var(--color-warn)' : 'var(--text-faint)'">{{ c.expiredCount }}</td>
            <td class="py-2 pl-1.5 text-right tabular-nums" style="color:var(--color-violet)">{{ c.scoreMedian ?? '-' }}</td>
          </tr>
        }
      </tbody>
    </table>
  `,
})
export class ChallengeTableComponent {
  readonly challenges = input.required<readonly ChallengeStats[]>();
  readonly selectedId = input<number | null>(null);
  readonly selectChallenge = output<number>();

  protected readonly accounts = accountPlayerCount;
  protected readonly guests = guestPlayerCount;
  protected readonly day = formatDay;
}
