import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { MODE_SECTIONS } from '../../../domain/admin-navigation';
import { monthOf } from '../../../domain/challenge';
import { DayPlayers, sourceLabelKey } from '../../../domain/dashboard';

/**
 * Qui a joué ce jour-là, tous modes : le nombre de joueurs différents, puis une ligne par mode, qui mène à sa page. La barre d'un mode est sa part des
 * joueurs du jour ; les modes ne s'additionnent pas, un joueur compte dans chacun de ceux où il a joué.
 * Puis les comptes ouverts et les joueurs arrivés ce jour-là, par source.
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
          <a [routerLink]="'/admin/' + row.path" [queryParams]="row.queryParams" class="flex min-h-11 flex-col justify-center gap-1.5 py-1.5 text-sm hover:underline" [attr.data-testid]="'day-mode-' + row.mode">
            <span class="flex items-baseline justify-between gap-3">
              <span class="text-(--text-hi)">{{ row.label | translate }}</span>
              <span class="tabular-nums text-(--text-hi)">{{ number().format(row.players) }} <span class="text-(--text-light)" aria-hidden="true">›</span></span>
            </span>
            <span class="block h-1.5 overflow-hidden rounded-full bg-(--bg-inactive)" aria-hidden="true">
              <span class="block h-full rounded-full bg-(--color-violet)" [style.width.%]="row.share"></span>
            </span>
          </a>
        </li>
      }
    </ul>
    <p class="flex items-baseline justify-between gap-2 text-xs text-(--text-muted)" data-testid="day-accounts">
      <span>{{ (day().accountsCreated > 1 ? 'admin.dashboard.accountsCreated' : 'admin.dashboard.accountCreated') | translate }}</span>
      <span class="font-semibold tabular-nums text-(--text-hi)">{{ number().format(day().accountsCreated) }}</span>
    </p>
    @if (day().arrivals.length > 0) {
      <p class="flex items-baseline justify-between gap-2 text-xs text-(--text-muted)" data-testid="day-arrivals">
        <span>{{ 'admin.dashboard.arrived' | translate }}</span>
        <span class="text-right">
          @for (a of day().arrivals; track a.source; let last = $last) {
            <span class="font-semibold tabular-nums text-(--text-hi)">{{ number().format(a.count) }}</span>
            {{ sourceKey(a.source) ? (sourceKey(a.source)! | translate) : a.source }}@if (!last) { · }
          }
        </span>
      </p>
    }
  `,
})
export class DayPlayersComponent {
  readonly day = input.required<DayPlayers>();
  /** Le jour affiché (`aaaa-mm-jj`) : la page Défi s'ouvre sur son mois. */
  readonly date = input<string | null>(null);
  readonly lang = input('fr');

  protected readonly sourceKey = sourceLabelKey;
  protected readonly number = computed(() => new Intl.NumberFormat(this.lang()));
  protected readonly form = computed(() => (new Intl.PluralRules(this.lang()).select(this.day().players) === 'one' ? 'one' : 'other'));
  protected readonly rows = computed(() => {
    const { players: total, modes } = this.day();
    const date = this.date();
    return MODE_SECTIONS.map(m => {
      const players = modes.find(x => x.mode === m.mode)?.players ?? 0;
      const queryParams = m.mode === 'daily' && date !== null ? { mois: monthOf(date) } : null;
      return { ...m, players, queryParams, share: total === 0 ? 0 : Math.min(100, (100 * players) / total) };
    });
  });
}
