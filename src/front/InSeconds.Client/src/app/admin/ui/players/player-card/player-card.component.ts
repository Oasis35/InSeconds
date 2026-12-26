import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { RegisteredPlayer } from '../../../domain/registered-player';
import { PermissionChipsComponent } from '../permission-chips/permission-chips.component';
import { PlayerIconComponent } from '../player-icon/player-icon.component';

/**
 * Un compte inscrit en carte (onglet Joueurs, téléphone) : le pseudo, la série et les gels, puis la date d'inscription, les parties, la dernière
 * visite et ses droits en pastilles. La carte entière ouvre la feuille de détail du compte (rendue par la page), où sont les interrupteurs.
 * L'email n'y est pas : il reste dans le tableau du PC, masqué tant qu'on ne clique pas dessus (minimisation, RGPD).
 */
@Component({
  selector: 'li[appPlayerCard]',
  imports: [DatePipe, TranslatePipe, PermissionChipsComponent, PlayerIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'data-testid': 'registered-player',
    class: 'block px-4 py-3 cursor-pointer',
    style: 'border-top:1px solid var(--border-subtle)',
    '[style.background]': "open() ? 'var(--bg-inactive)' : null",
    '(click)': 'opened.emit()',
  },
  template: `
    <div class="flex items-center gap-2">
      <button type="button" data-testid="open-player" (click)="opened.emit(); $event.stopPropagation()" [attr.aria-pressed]="open()"
        class="flex-1 min-w-0 min-h-11 inline-flex items-center gap-1.5 text-left">
        <span class="font-medium truncate text-(--text-hi)">{{ player().pseudo ?? '-' }}</span>
        @if (player().isAdmin) {
          <span class="shrink-0 text-xs font-semibold px-1.5 py-0.5 rounded-full"
            style="color:var(--color-violet);background:rgb(var(--rgb-violet) / 0.15)">{{ 'admin.players.adminBadge' | translate }}</span>
        }
      </button>
      <span class="inline-flex items-center gap-1 text-sm tabular-nums" [title]="player().streakProtected ? ('admin.players.streakProtected' | translate) : ''"
        [style.color]="player().streakProtected ? 'var(--color-accent-2)' : (player().currentStreak > 0 ? 'var(--color-accent-3)' : 'var(--text-faint)')">
        <app-player-icon [name]="player().streakProtected ? 'snowflake' : 'flame'" />{{ player().currentStreak }}
      </span>
      <span class="inline-flex items-center gap-1 text-sm tabular-nums" [style.color]="player().streakFreezes > 0 ? 'var(--color-accent-2)' : 'var(--text-faint)'">
        <app-player-icon name="snowflake" />{{ player().streakFreezes }}
      </span>
    </div>
    <div class="flex items-center gap-2 text-xs text-(--text-muted)">
      <span class="min-w-0 truncate" data-testid="player-summary">
        {{ 'admin.players.createdOn' | translate: { date: (player().createdAt | date: 'dd/MM/yy') } }} ·
        {{ 'admin.players.gamesCount' | translate: { count: player().gamesPlayed } }} ·
        @if (player().lastSeenAt; as lastSeenAt) {
          {{ 'admin.players.seenOn' | translate: { date: (lastSeenAt | date: 'dd/MM') } }}
        } @else {
          {{ 'admin.players.neverSeen' | translate }}
        }
      </span>
    </div>
    @if (player().permissions.length > 0 || player().notifications) {
      <app-permission-chips class="mt-1.5" [keys]="player().permissions" [notified]="!!player().notifications" />
    }
  `,
})
export class PlayerCardComponent {
  readonly player = input.required<RegisteredPlayer>();
  /** La feuille de ce compte est ouverte : un fond la marque. */
  readonly open = input(false);
  readonly opened = output();
}
