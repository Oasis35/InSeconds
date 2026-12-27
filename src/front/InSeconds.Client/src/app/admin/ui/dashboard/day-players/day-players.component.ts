import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { DayPlayers } from '../../../domain/dashboard';

/** Chaque mode que l'admin sait montrer, dans l'ordre du menu Jeux, avec sa page. */
const MODES = [
  { mode: 'daily', labelKey: 'admin.nav.daily', path: '/admin/historique' },
  { mode: 'playlists', labelKey: 'admin.nav.playlists', path: '/admin/playlists' },
  { mode: 'live', labelKey: 'admin.nav.live', path: '/admin/live' },
] as const;

/**
 * Qui a joué ce jour-là, tous modes : le nombre de joueurs différents, puis une ligne par mode, qui mène à sa page. La barre d'un mode est sa part des
 * joueurs du jour ; les modes ne s'additionnent pas, un joueur compte dans chacun de ceux où il a joué.
 */
@Component({
  selector: 'app-day-players',
  imports: [RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-w-0 flex-col gap-1' },
  template: `
    <p class="flex items-baseline gap-2" data-testid="day-players-total">
      <span class="text-3xl font-bold leading-tight tabular-nums text-(--text-hi)">{{ number().format(day().players) }}</span>
      <span class="text-sm text-(--text-light)">{{ 'admin.dashboard.playersOfDay.' + form() | translate }}</span>
    </p>
    <ul class="flex flex-col">
      @for (row of rows(); track row.mode) {
        <li>
          <a [routerLink]="row.path" class="flex min-h-11 flex-col justify-center gap-1.5 py-1.5 text-sm hover:underline" [attr.data-testid]="'day-mode-' + row.mode">
            <span class="flex items-baseline justify-between gap-3">
              <span class="text-(--text-hi)">{{ row.labelKey | translate }}</span>
              <span class="tabular-nums text-(--text-hi)">{{ number().format(row.players) }} <span class="text-(--text-light)" aria-hidden="true">›</span></span>
            </span>
            <span class="block h-1.5 overflow-hidden rounded-full bg-(--bg-inactive)" aria-hidden="true">
              <span class="block h-full rounded-full bg-(--color-violet)" [style.width.%]="row.share"></span>
            </span>
          </a>
        </li>
      }
    </ul>
  `,
})
export class DayPlayersComponent {
  readonly day = input.required<DayPlayers>();
  readonly lang = input('fr');

  protected readonly number = computed(() => new Intl.NumberFormat(this.lang()));
  protected readonly form = computed(() => (new Intl.PluralRules(this.lang()).select(this.day().players) === 'one' ? 'one' : 'other'));
  protected readonly rows = computed(() => {
    const { players: total, modes } = this.day();
    return MODES.map(m => {
      const players = modes.find(x => x.mode === m.mode)?.players ?? 0;
      return { ...m, players, share: total === 0 ? 0 : Math.min(100, (100 * players) / total) };
    });
  });
}
