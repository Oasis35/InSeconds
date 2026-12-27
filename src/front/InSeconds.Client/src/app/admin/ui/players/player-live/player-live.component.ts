import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PlayerLive } from '../../../domain/player-modes';

/** Les lignes derrière la carte « Live » d'un joueur : ses parties des 30 derniers jours ; une partie qui n'est pas allée au bout dit combien de morceaux elle a eus. */
@Component({
  selector: 'app-player-live',
  imports: [DatePipe, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0 text-sm' },
  template: `
    @if (live(); as found) {
      <h3 class="mb-1.5 text-xs text-(--text-muted)">{{ 'admin.players.recentGames' | translate }}</h3>
      <ul class="flex flex-col">
        @for (game of found.recent; track $index) {
          <li class="flex items-baseline gap-3 py-2" style="border-top:1px solid var(--border-subtle)" data-testid="player-live-game">
            <span class="min-w-0 flex-1 text-(--text-hi) tabular-nums">{{ game.startedAt | date: 'dd/MM' }}<span class="text-(--text-light)"> · {{ game.startedAt | date: 'HH:mm' }}</span></span>
            @if (game.stops < found.stopsPerGame) {
              <span class="shrink-0 text-(--text-light)">{{ 'admin.players.live.stops' | translate: { count: game.stops, total: found.stopsPerGame } }}</span>
            }
            <span class="min-w-16 shrink-0 text-right text-(--text-hi) tabular-nums">{{ number().format(game.score) }}</span>
          </li>
        } @empty {
          <li class="text-(--text-muted)" data-testid="player-live-empty">{{ 'admin.players.historyEmpty' | translate }}</li>
        }
      </ul>
    }
  `,
})
export class PlayerLiveComponent {
  readonly live = input.required<PlayerLive | null>();
  readonly lang = input('fr');

  protected readonly number = computed(() => new Intl.NumberFormat(this.lang()));
}
