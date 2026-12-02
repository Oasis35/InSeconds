import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { errorMessageKey } from '../../../core/errors/error-messages';
import { ButtonComponent } from '../../../ui/button/button.component';
import { ErrorMessageComponent } from '../../../ui/error-message/error-message.component';
import { StatsStore } from '../../data-access/stats.store';
import { todayUtc } from '../../domain/dashboard';
import { fillDays, unknownSourceCount } from '../../domain/stats';
import { DashboardArrivalsComponent } from '../../ui/dashboard/dashboard-arrivals/dashboard-arrivals.component';
import { AudienceFiguresComponent } from '../../ui/stats/audience-figures/audience-figures.component';
import { StatsCohortTableComponent } from '../../ui/stats/stats-cohort-table/stats-cohort-table.component';
import { BarLegend, DayBar, StatsDayBarsComponent } from '../../ui/stats/stats-day-bars/stats-day-bars.component';
import { StatsPeriodComponent } from '../../ui/stats/stats-period/stats-period.component';

const SOURCE_KEYS = ['instagram', 'tiktok', 'share', 'direct', 'other'];
const DEVICE_KEYS = ['phone', 'tablet', 'desktop', 'unknown'];

/**
 * `/admin/audience` (Pilotage) : qui vient et s'il revient, sur une période (7, 30 ou 90 jours). Les **arrivés** (joueurs créés sur la
 * période), ceux qui **ont joué**, les **actifs** (ont joué), puis les joueurs **connus** et **vus**, chaque chiffre avec sa définition ;
 * d'où viennent les arrivés ; s'ils reviennent (J+1, J+7) en tout, par source et par appareil, les petits effectifs grisés ; les joueurs par
 * jour, les jours sans partie à zéro. L'appareil est déduit de l'en-tête du navigateur à l'arrivée, jamais demandé au joueur. Un seul mot
 * pour « nouveau » : **arrivé** (un joueur créé). Écran d'admin : vert, jaune et rouge hors de la direction artistique du jeu, par choix.
 */
@Component({
  selector: 'app-admin-audience-page',
  imports: [
    TranslatePipe, ButtonComponent, ErrorMessageComponent, StatsPeriodComponent, AudienceFiguresComponent, DashboardArrivalsComponent,
    StatsCohortTableComponent, StatsDayBarsComponent,
  ],
  providers: [StatsStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex w-full min-w-0 justify-center' },
  template: `
    <section class="w-full max-w-2xl lg:max-w-none grid gap-4 lg:grid-cols-2 lg:items-start" data-testid="admin-audience-page">
      <app-stats-period class="lg:col-span-2" [period]="store.period()" (periodSelected)="store.selectPeriod($event)" />

      @if (store.error(); as error) {
        <div class="lg:col-span-2 flex flex-col items-start gap-2">
          <app-error-message class="w-full" [messageKey]="errorMessageKey(error.code)" [traceId]="error.traceId" />
          <button type="button" appButton variant="secondary" size="sm" (click)="store.load(store.period())" data-testid="stats-retry">{{ 'common.retry' | translate }}</button>
        </div>
      }

      @if (store.stats(); as stats) {
        <div class="flex flex-col gap-4 min-w-0">
          <app-audience-figures [arrived]="stats.overall.newPlayers" [arrivedWhoPlayed]="stats.arrivedWhoPlayed" [active]="stats.activePlayers"
            [days]="stats.days" [players]="store.players()" />

          <app-dashboard-arrivals [arrivals]="arrivals()" [days]="stats.days" [unknown]="unknownSources()" />

          <div class="rounded-(--radius-card) p-4 flex flex-col gap-2" style="background:var(--bg-surface)" data-testid="audience-days">
            <h2 class="text-sm font-semibold">{{ 'admin.audience.daysTitle' | translate }}</h2>
            <app-stats-day-bars [bars]="playerBars()" [legend]="playerLegend" totalKey="admin.audience.daysTotal" ariaLabel="admin.audience.daysTitle" />
            <p class="text-xs" style="color:var(--text-muted)">{{ 'admin.audience.daysHint' | translate }}</p>
            @if (emptyDays() > 0) {
              <p class="text-xs" style="color:var(--color-warn)" data-testid="audience-empty-days">{{ 'admin.stats.emptyDays' | translate: { count: emptyDays() } }}</p>
            }
          </div>
        </div>

        <div class="flex flex-col gap-4 min-w-0">
          <div class="rounded-(--radius-card) p-4 flex flex-col gap-2" style="background:var(--bg-surface)" data-testid="stats-sources">
            <h2 class="text-sm font-semibold">{{ 'admin.stats.returnBySource' | translate }}</h2>
            <app-stats-cohort-table [rows]="stats.sources" [overall]="stats.overall" labelPrefix="admin.sources" [knownKeys]="sourceKeys" />
            <p class="text-xs" style="color:var(--text-muted)">{{ 'admin.stats.returnNote' | translate }}</p>
          </div>

          <div class="rounded-(--radius-card) p-4 flex flex-col gap-2" style="background:var(--bg-surface)" data-testid="stats-devices">
            <h2 class="text-sm font-semibold">{{ 'admin.stats.returnByDevice' | translate }}</h2>
            <app-stats-cohort-table [rows]="stats.devices" labelPrefix="admin.stats.devices" [knownKeys]="deviceKeys" />
          </div>
        </div>
      } @else if (store.isPending()) {
        <p class="lg:col-span-2 rounded-(--radius-card) p-5 text-sm text-center" style="background:var(--bg-surface);color:var(--text-muted)" data-testid="stats-loading">{{ 'admin.stats.loading' | translate }}</p>
      }
    </section>
  `,
})
export class AudiencePage {
  protected readonly store = inject(StatsStore);
  protected readonly errorMessageKey = errorMessageKey;
  protected readonly sourceKeys = SOURCE_KEYS;
  protected readonly deviceKeys = DEVICE_KEYS;

  /** Habitués en violet foncé, premières parties en violet clair : les autres joueurs, deux teintes. */
  protected readonly playerLegend: readonly BarLegend[] = [
    { labelKey: 'admin.audience.returning', color: 'var(--avatar-3)' },
    { labelKey: 'admin.audience.firstGame', color: 'var(--avatar-2)' },
  ];

  protected readonly arrivals = computed(() =>
    (this.store.stats()?.sources ?? []).filter(s => s.newPlayers > 0).map(s => ({ source: s.key, count: s.newPlayers })));
  protected readonly unknownSources = computed(() => {
    const stats = this.store.stats();
    return stats ? unknownSourceCount(stats) : 0;
  });

  /** Un point par jour de la période : un jour sans partie est une barre à zéro, pas un trou. */
  private readonly days = computed(() => {
    const stats = this.store.stats();
    return stats ? fillDays(stats.daily, stats.days, todayUtc(new Date())) : [];
  });
  protected readonly playerBars = computed<DayBar[]>(() =>
    this.days().map(d => ({ day: d.day, parts: [d.players - d.firstTimePlayers, d.firstTimePlayers] })));
  protected readonly emptyDays = computed(() => this.days().filter(d => d.players === 0).length);

  constructor() {
    void this.store.load(this.store.period());
    void this.store.loadPlayers();
  }
}
