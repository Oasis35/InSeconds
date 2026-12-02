import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PlayerBreakdown } from '../../../domain/dashboard';

/**
 * Les joueurs de la période, chaque chiffre avec sa définition écrite dessous (jamais seulement en infobulle, invisible au toucher) :
 * **arrivés** (créés sur la période), **ont joué** (parmi eux), **actifs** (ont joué, arrivés ou non). En dessous, ce que le jeu ne dit
 * pas : les joueurs **connus** et ceux seulement **vus** (ils ont ouvert le site, joué ou non), qui ne dépendent pas de la période.
 */
@Component({
  selector: 'app-audience-figures',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rounded-(--radius-card) p-4 flex flex-col gap-3" style="background:var(--bg-surface)" data-testid="audience-figures">
      <h2 class="text-sm font-semibold">{{ 'admin.audience.figuresTitle' | translate: { days: days() } }}</h2>
      <div class="grid grid-cols-3 gap-2 text-center">
        <div class="rounded-lg py-2 px-1" style="background:var(--bg-inactive)" data-testid="figure-arrived">
          <p class="text-2xl font-bold leading-tight tabular-nums" style="color:var(--text-hi)">{{ arrived() }}</p>
          <p class="text-xs" style="color:var(--text-muted)">{{ 'admin.audience.arrived' | translate }}</p>
        </div>
        <div class="rounded-lg py-2 px-1" style="background:var(--bg-inactive)" data-testid="figure-played">
          <p class="text-2xl font-bold leading-tight tabular-nums" style="color:var(--text-hi)">{{ arrivedWhoPlayed() }}</p>
          <p class="text-xs" style="color:var(--text-muted)">{{ 'admin.audience.played' | translate }}</p>
        </div>
        <div class="rounded-lg py-2 px-1" style="background:var(--bg-inactive)" data-testid="figure-active">
          <p class="text-2xl font-bold leading-tight tabular-nums" style="color:var(--text-hi)">{{ active() }}</p>
          <p class="text-xs" style="color:var(--text-muted)">{{ 'admin.audience.active' | translate }}</p>
        </div>
      </div>
      <dl class="flex flex-col gap-1 text-xs" style="color:var(--text-muted)" data-testid="figure-definitions">
        <div><dt class="inline font-semibold" style="color:var(--text-light)">{{ 'admin.audience.arrived' | translate }} : </dt><dd class="inline">{{ 'admin.audience.arrivedDef' | translate }}</dd></div>
        <div><dt class="inline font-semibold" style="color:var(--text-light)">{{ 'admin.audience.played' | translate }} : </dt><dd class="inline">{{ 'admin.audience.playedDef' | translate }}</dd></div>
        <div><dt class="inline font-semibold" style="color:var(--text-light)">{{ 'admin.audience.active' | translate }} : </dt><dd class="inline">{{ 'admin.audience.activeDef' | translate }}</dd></div>
      </dl>

      @if (players(); as p) {
        <div class="pt-3 flex flex-col gap-2" style="border-top:1px solid var(--border-medium)" data-testid="figure-known">
          <p class="text-xs" style="color:var(--text-muted)">
            <span class="font-semibold tabular-nums" style="color:var(--text-hi)">{{ p.totalGuests + p.totalRegistered }}</span>
            {{ 'admin.audience.known' | translate }}
            ({{ 'admin.audience.knownSplit' | translate: { guests: p.totalGuests, accounts: p.totalRegistered } }}) ·
            <span class="font-semibold tabular-nums" style="color:var(--text-hi)">{{ p.activeLast7Days }}</span> {{ 'admin.audience.seen7d' | translate }} ·
            <span class="font-semibold tabular-nums" style="color:var(--text-hi)">{{ p.activeLast30Days }}</span> {{ 'admin.audience.seen30d' | translate }}
          </p>
          <p class="text-xs" style="color:var(--text-muted)">{{ 'admin.audience.seenDef' | translate }}</p>
        </div>
      }
    </div>
  `,
})
export class AudienceFiguresComponent {
  /** Les arrivés de la période. */
  readonly arrived = input.required<number>();
  /** Parmi eux, ceux qui ont joué. */
  readonly arrivedWhoPlayed = input.required<number>();
  /** Les joueurs différents qui ont joué sur la période. */
  readonly active = input.required<number>();
  readonly days = input.required<number>();
  /** Les joueurs connus et vus ; `null` : le bloc se masque. */
  readonly players = input<PlayerBreakdown | null>(null);
}
