import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { errorMessageKey } from '../../../core/errors/error-messages';
import { LanguageService } from '../../../core/i18n/language.service';
import { ButtonComponent } from '../../../ui/button/button.component';
import { ErrorMessageComponent } from '../../../ui/error-message/error-message.component';
import { ChallengesStore } from '../../data-access/challenges.store';
import { StatsStore } from '../../data-access/stats.store';
import { formatMonth, neighbourMonth } from '../../domain/challenge';
import { todayUtc } from '../../domain/dashboard';
import { fillDays, gameTotals, pendingParts } from '../../domain/stats';
import { ChallengeMonthComponent } from '../../ui/challenges/challenge-month/challenge-month.component';
import { GameSummaryComponent } from '../../ui/stats/game-summary/game-summary.component';
import { StatsAnswersComponent } from '../../ui/stats/stats-answers/stats-answers.component';
import { BarLegend, DayBar, StatsDayBarsComponent } from '../../ui/stats/stats-day-bars/stats-day-bars.component';
import { StatsPeriodComponent } from '../../ui/stats/stats-period/stats-period.component';

/**
 * `/admin/jeu` (Pilotage) : ce que les joueurs font du défi, sur une période (7, 30 ou 90 jours). Les parties commencées, le **taux de
 * complétion** (terminées sur commencées, les parties en cours exclues : le dénominateur est écrit), les issues (terminées, abandonnées,
 * inachevées, en cours), les parties par jour (les jours sans partie à zéro), le score médian par jour, les réponses et les paliers
 * d'écoute, puis « Les défis du mois » avec ‹ › de mois : un toucher sur une ligne ouvre Jour sur ce jour. Écran d'admin : vert, jaune
 * et rouge hors de la direction artistique du jeu, par choix.
 */
@Component({
  selector: 'app-admin-game-page',
  imports: [
    TranslatePipe, ButtonComponent, ErrorMessageComponent, StatsPeriodComponent, GameSummaryComponent, StatsDayBarsComponent, StatsAnswersComponent,
    ChallengeMonthComponent,
  ],
  providers: [StatsStore, ChallengesStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex w-full min-w-0 justify-center' },
  template: `
    <section class="w-full max-w-2xl lg:max-w-none grid gap-4 lg:grid-cols-2 lg:items-start" data-testid="admin-game-page">
      <app-stats-period class="lg:col-span-2" [period]="store.period()" (periodSelected)="store.selectPeriod($event)" />

      @if (store.error(); as error) {
        <div class="lg:col-span-2 flex flex-col items-start gap-2">
          <app-error-message class="w-full" [messageKey]="errorMessageKey(error.code)" [traceId]="error.traceId" />
          <button type="button" appButton variant="secondary" size="sm" (click)="store.load(store.period())" data-testid="stats-retry">{{ 'common.retry' | translate }}</button>
        </div>
      }

      @if (store.stats(); as stats) {
        <div class="flex flex-col gap-4 min-w-0">
          <app-game-summary [totals]="totals()" [medianScore]="stats.medianScore" [days]="stats.days" />

          <div class="rounded-(--radius-card) p-4 flex flex-col gap-2" style="background:var(--bg-surface)" data-testid="stats-games">
            <h2 class="text-sm font-semibold">{{ 'admin.stats.gamesTitle' | translate }}</h2>
            <app-stats-day-bars [bars]="gameBars()" [legend]="gameLegend" totalKey="admin.game.total" ariaLabel="admin.stats.gamesTitle" />
            @if (totals().emptyDays > 0) {
              <p class="text-xs" style="color:var(--color-warn)" data-testid="game-empty-days">{{ 'admin.stats.emptyDays' | translate: { count: totals().emptyDays } }}</p>
            }
          </div>
        </div>

        <div class="flex flex-col gap-4 min-w-0">
          <div class="rounded-(--radius-card) p-4 flex flex-col gap-2" style="background:var(--bg-surface)" data-testid="stats-scores">
            <h2 class="text-sm font-semibold">{{ 'admin.game.scoresTitle' | translate }}</h2>
            <app-stats-day-bars [bars]="scoreBars()" [legend]="scoreLegend" [stacked]="false" ariaLabel="admin.game.scoresTitle" />
            <p class="text-xs" style="color:var(--text-muted)">{{ 'admin.game.scoresHint' | translate }}</p>
          </div>

          <div class="rounded-(--radius-card) p-4 flex flex-col gap-2" style="background:var(--bg-surface)" data-testid="stats-answers-card">
            <h2 class="text-sm font-semibold">{{ 'admin.stats.answersTitle' | translate }}</h2>
            <app-stats-answers [answers]="stats.answers" />
          </div>
        </div>
      } @else if (store.isPending()) {
        <p class="lg:col-span-2 rounded-(--radius-card) p-5 text-sm text-center" style="background:var(--bg-surface);color:var(--text-muted)" data-testid="stats-loading">{{ 'admin.stats.loading' | translate }}</p>
      }

      @if (challenges.isFulfilled()) {
        <app-challenge-month class="lg:col-span-2" [label]="monthLabel()" [challenges]="challenges.statsForMonth()" [loading]="monthLoading()"
          [canGoToPrevious]="previousMonth() !== null" [canGoToNext]="nextMonth() !== null"
          (previous)="goToMonth(previousMonth())" (next)="goToMonth(nextMonth())" (challengePicked)="openDay($event)" />
      }
    </section>
  `,
})
export class JeuPage {
  protected readonly store = inject(StatsStore);
  /** Les défis du mois affiché (30 derniers à l'ouverture, un mois de plus à chaque ‹ ›). */
  protected readonly challenges = inject(ChallengesStore);
  protected readonly errorMessageKey = errorMessageKey;
  private readonly language = inject(LanguageService);
  private readonly router = inject(Router);

  protected readonly gameLegend: readonly BarLegend[] = [
    { labelKey: 'admin.game.completed', color: 'var(--color-success)' },
    { labelKey: 'admin.game.abandoned', color: 'var(--color-warn)' },
    { labelKey: 'admin.game.expired', color: 'var(--color-fail)' },
    { labelKey: 'admin.game.pending', color: 'var(--text-slate)' },
  ];
  protected readonly scoreLegend: readonly BarLegend[] = [{ labelKey: 'admin.game.median', color: 'var(--color-violet)' }];

  /** Un point par jour de la période : un jour sans partie est une barre à zéro, pas un trou. */
  private readonly days = computed(() => {
    const stats = this.store.stats();
    return stats ? fillDays(stats.daily, stats.days, todayUtc(new Date())) : [];
  });
  protected readonly totals = computed(() => gameTotals(this.days()));
  protected readonly gameBars = computed<DayBar[]>(() =>
    this.days().map(d => ({ day: d.day, parts: [d.completed, d.abandoned, d.expired, pendingParts(d)] })));
  protected readonly scoreBars = computed<DayBar[]>(() => this.days().map(d => ({ day: d.day, parts: [d.medianScore] })));

  protected readonly monthLabel = computed(() => formatMonth(this.challenges.month(), this.language.current()));
  protected readonly monthLoading = computed(() => this.challenges.loadingMonth() === this.challenges.month());
  protected readonly previousMonth = computed(() => neighbourMonth(this.challenges.months(), this.challenges.month(), -1));
  protected readonly nextMonth = computed(() => neighbourMonth(this.challenges.months(), this.challenges.month(), 1));

  constructor() {
    void this.store.load(this.store.period());
    void this.challenges.load();
  }

  protected goToMonth(month: string | null): void {
    if (month !== null) void this.challenges.requestMonth(month);
  }

  /** Ouvre Jour sur le jour du défi choisi ; Retour revient ici. */
  protected openDay(id: number): void {
    const day = this.challenges.statsForMonth().find(c => c.id === id)?.date;
    if (day) void this.router.navigate(['/admin', 'dashboard'], { queryParams: { jour: day } });
  }
}
