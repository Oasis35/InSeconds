import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { errorMessageKey } from '../../../core/errors/error-messages';
import { LanguageService } from '../../../core/i18n/language.service';
import { AdminNotificationsApi } from '../../data-access/notifications.api';
import { StatsStore } from '../../data-access/stats.store';
import { AdminLoadErrorComponent } from '../../ui/load-state/admin-load-error.component';
import { AudienceFiguresComponent } from '../../ui/stats/audience-figures/audience-figures.component';
import { AudienceSourcesComponent } from '../../ui/stats/audience-sources/audience-sources.component';
import { AudienceWeeksComponent } from '../../ui/stats/audience-weeks/audience-weeks.component';
import { ModeFilterComponent } from '../../ui/stats/mode-filter/mode-filter.component';
import { StatsPeriodComponent } from '../../ui/stats/stats-period/stats-period.component';

/**
 * `/admin/audience` (Communauté) : le jeu garde-t-il ses joueurs ? Tous modes ou un seul, sur 7, 30 ou 90 jours terminés : trois chiffres (joueurs par jour,
 * habitués, nouveaux restés) et leur évolution, les joueurs par semaine, puis d'où viennent les nouveaux.
 */
@Component({
  selector: 'app-admin-audience-page',
  imports: [
    TranslatePipe, AdminLoadErrorComponent, ModeFilterComponent, StatsPeriodComponent, AudienceFiguresComponent, AudienceWeeksComponent, AudienceSourcesComponent,
  ],
  providers: [StatsStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex w-full min-w-0 justify-center' },
  template: `
    <h1 class="sr-only">{{ 'admin.nav.audience' | translate }}</h1>
    <section class="w-full max-w-2xl lg:max-w-none grid gap-4 lg:grid-cols-2 lg:items-start" data-testid="admin-audience-page">
      <div class="lg:col-span-2 min-w-0 flex flex-col gap-2 lg:flex-row lg:justify-between">
        <app-mode-filter [mode]="store.mode()" (modeSelected)="store.selectMode($event)" />
        <app-stats-period [period]="store.period()" (periodSelected)="store.selectPeriod($event)" />
      </div>

      @if (store.error(); as error) {
        <app-admin-load-error class="lg:col-span-2" [messageKey]="errorMessageKey(error.code)" [traceId]="error.traceId" (retry)="store.reload()" />
      }

      @if (store.stats(); as stats) {
        <app-audience-figures class="lg:col-span-2" [current]="stats.current" [previous]="stats.previous" [lang]="language.current()" />

        <div class="rounded-(--radius-card) p-4 flex flex-col gap-2 min-w-0 bg-(--bg-surface)" data-testid="audience-weeks">
          <h2 class="text-sm font-semibold">{{ 'admin.audience.weeksTitle' | translate }}</h2>
          <app-audience-weeks [weeks]="stats.weeks" />
          <p class="text-xs text-(--text-muted)">{{ 'admin.audience.weeksHint' | translate }}</p>
        </div>

        <div class="rounded-(--radius-card) p-4 flex flex-col gap-2 min-w-0 bg-(--bg-surface)" data-testid="audience-sources">
          <h2 class="text-sm font-semibold">{{ 'admin.audience.sourcesTitle' | translate }}</h2>
          <app-audience-sources [sources]="stats.sources" [showDay7]="stats.days > 7" [everyArrival]="stats.everyArrival" />
          @if (stats.sources.length > 0) {
            <p class="text-xs text-(--text-muted)" data-testid="sources-hint">{{ (stats.everyArrival ? 'admin.audience.sourcesHint' : 'admin.audience.sourcesHintMode') | translate }}</p>
          }
        </div>
      } @else if (store.isPending()) {
        <p class="lg:col-span-2 rounded-(--radius-card) p-5 text-sm text-center bg-(--bg-surface) text-(--text-muted)" data-testid="stats-loading">{{ 'admin.stats.loading' | translate }}</p>
      }

      @if (notified() !== null) {
        <p class="lg:col-span-2 rounded-(--radius-card) p-4 text-sm bg-(--bg-surface)" data-testid="audience-notifications">
          {{ 'admin.audience.notified' | translate: { count: notified(), guests: notifiedGuests() } }}
        </p>
      }
    </section>
  `,
})
export class AudiencePage {
  protected readonly store = inject(StatsStore);
  protected readonly language = inject(LanguageService);
  protected readonly errorMessageKey = errorMessageKey;

  /** Les joueurs, invités compris, qui reçoivent des notifications aujourd'hui (pas sur la période) ; `null` : pas encore lu, ou la lecture a échoué. */
  protected readonly notified = signal<number | null>(null);
  protected readonly notifiedGuests = signal(0);

  constructor() {
    void this.store.reload();
    void inject(AdminNotificationsApi)
      .subscribers()
      .then(subscribers => {
        this.notifiedGuests.set([...subscribers.values()].filter(s => s.guest).length);
        this.notified.set(subscribers.size);
      })
      .catch(() => undefined);
  }
}
