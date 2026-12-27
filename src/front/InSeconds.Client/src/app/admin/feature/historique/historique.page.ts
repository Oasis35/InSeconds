import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { errorMessageKey } from '../../../core/errors/error-messages';
import { LanguageService } from '../../../core/i18n/language.service';
import { ChallengesStore } from '../../data-access/challenges.store';
import { formatMonth, neighbourMonth } from '../../domain/challenge';
import { ChallengeMonthComponent } from '../../ui/challenges/challenge-month/challenge-month.component';
import { AdminLoadErrorComponent } from '../../ui/load-state/admin-load-error.component';

/**
 * `/admin/historique` (Jeux, page « Défi ») : la liste des défis d'un mois, et rien d'autre. Le mois se change avec ‹ › ou se choisit en touchant son
 * nom ; il vit dans l'adresse (`?mois=aaaa-mm`), pour que Retour depuis Jour y revienne. Un toucher sur une ligne ouvre Jour sur ce jour.
 */
@Component({
  selector: 'app-admin-history-page',
  imports: [TranslatePipe, AdminLoadErrorComponent, ChallengeMonthComponent],
  providers: [ChallengesStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex w-full min-w-0 justify-center' },
  template: `
    <h1 class="sr-only">{{ 'admin.nav.daily' | translate }}</h1>
    <section class="w-full max-w-2xl lg:max-w-4xl flex flex-col gap-4 min-w-0" data-testid="admin-history-page">
      @if (challenges.error(); as error) {
        <app-admin-load-error [messageKey]="errorMessageKey(error.code)" [traceId]="error.traceId" (retry)="challenges.load()" />
      }

      @if (challenges.isFulfilled()) {
        <app-challenge-month [label]="monthLabel()" [month]="challenges.month()" [months]="challenges.months()" [locale]="language.current()"
          [challenges]="challenges.statsForMonth()" [loading]="monthLoading()"
          [canGoToPrevious]="previousMonth() !== null" [canGoToNext]="nextMonth() !== null"
          (previous)="goToMonth(previousMonth())" (next)="goToMonth(nextMonth())" (monthPicked)="goToMonth($event)"
          (challengePicked)="openDay($event)" />
      } @else if (challenges.isPending()) {
        <p class="rounded-(--radius-card) p-5 text-sm text-center bg-(--bg-surface) text-(--text-muted)" data-testid="history-loading">{{ 'admin.history.monthLoading' | translate }}</p>
      }
    </section>
  `,
})
export class HistoriquePage {
  protected readonly challenges = inject(ChallengesStore);
  protected readonly language = inject(LanguageService);
  protected readonly errorMessageKey = errorMessageKey;
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly params = toSignal(this.route.queryParamMap);

  protected readonly monthLabel = computed(() => formatMonth(this.challenges.month(), this.language.current()));
  protected readonly monthLoading = computed(() => this.challenges.loadingMonth() === this.challenges.month());
  protected readonly previousMonth = computed(() => neighbourMonth(this.challenges.months(), this.challenges.month(), -1));
  protected readonly nextMonth = computed(() => neighbourMonth(this.challenges.months(), this.challenges.month(), 1));

  constructor() {
    // L'adresse → le mois affiché ; un mois sans défi (ou une valeur quelconque) laisse le store en choisir un.
    effect(() => {
      const month = this.params()?.get('mois') ?? null;
      untracked(() => void this.challenges.requestMonth(month));
    });
    void this.challenges.load();
  }

  /** Écrit le mois dans l'adresse sans empiler : Retour quitte la page, il ne remonte pas les mois feuilletés. */
  protected goToMonth(month: string | null): void {
    if (month === null) return;
    void this.router.navigate([], { relativeTo: this.route, queryParams: { mois: month }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  /** Ouvre Jour sur le jour du défi choisi ; Retour revient ici, sur le même mois. */
  protected openDay(id: number): void {
    const day = this.challenges.statsForMonth().find(c => c.id === id)?.date;
    if (day) void this.router.navigate(['/admin', 'dashboard'], { queryParams: { jour: day } });
  }
}
