import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { dayFunnel } from '../../../domain/day-view';
import { DayFunnelComponent } from '../day-funnel/day-funnel.component';
import { DayKpis, sourceLabelKey } from '../../../domain/dashboard';

/**
 * Les chiffres du jour, dans la carte du jour de l'accueil : trois tuiles (ont fini, nouveaux joueurs, score médian, en violet : les
 * autres joueurs), puis un volet « Détail », déplié d'office sur PC, replié sur téléphone (`openByDefault`) : en cours ou inachevées, abandons, part qui finit, comptes créés ; les
 * joueurs arrivés ce jour-là par source ; parmi ceux qui ont fini, les habitués et les nouveaux (côte à côte sur PC). Sans défi ce
 * jour-là : le message à la place.
 */
@Component({
  selector: 'app-dashboard-kpis',
  imports: [DatePipe, DecimalPipe, TranslatePipe, DayFunnelComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (kpis(); as kpis) {
      <div class="grid grid-cols-3 gap-2 text-center">
        <div class="rounded-lg py-2 px-1" style="background:var(--bg-inactive)" data-testid="kpi-completed">
          <p class="text-2xl font-bold leading-tight tabular-nums" style="color:var(--text-hi)">{{ kpis.completedCount }}</p>
          <p class="text-[11px]" style="color:var(--text-muted)">{{ 'admin.dashboard.kpiCompleted' | translate }}</p>
        </div>
        <div class="rounded-lg py-2 px-1" style="background:var(--bg-inactive)" data-testid="kpi-new">
          <p class="text-2xl font-bold leading-tight tabular-nums" style="color:var(--text-hi)">{{ kpis.newPlayersCount }}</p>
          <p class="text-[11px]" style="color:var(--text-muted)" [title]="'admin.dashboard.kpiNewHint' | translate">{{ 'admin.dashboard.kpiNew' | translate }}</p>
        </div>
        <div class="rounded-lg py-2 px-1" style="background:var(--bg-inactive)" data-testid="kpi-median">
          <p class="text-2xl font-bold leading-tight tabular-nums" style="color:var(--color-violet)">
            {{ kpis.medianScore !== null ? (kpis.medianScore | number: '1.0-0') : '-' }}
          </p>
          <p class="text-[11px]" style="color:var(--text-muted)">{{ 'admin.dashboard.kpiMedian' | translate }}</p>
        </div>
      </div>
      <!-- Le détail, déplié d'office sur PC : en cours, abandons, part qui finit, comptes ; les arrivés ; habitués et nouveaux. -->
      <button type="button" (click)="detailsOpen.set(!detailsOpen())" [attr.aria-expanded]="detailsOpen()" aria-controls="kpi-more"
        class="self-center py-2 -my-2 text-xs hover:text-(--text-hi)" style="color:var(--text-muted)" data-testid="kpi-toggle">
        {{ 'admin.dashboard.details' | translate }} <span aria-hidden="true">{{ detailsOpen() ? '▴' : '▾' }}</span>
      </button>
      @if (detailsOpen()) {
        <div id="kpi-more" class="-mt-2 grid grid-cols-1 lg:grid-cols-[auto_auto] justify-center gap-x-6 gap-y-0.5 text-xs text-center"
          style="color:var(--text-muted)">
          <app-day-funnel class="lg:col-span-2 text-left" [funnel]="funnel()!" />
          <p class="lg:col-span-2" data-testid="kpi-details">
            <span class="kpi-number">{{ kpis.accountsCreatedCount }}</span> {{ (kpis.accountsCreatedCount > 1 ? 'admin.dashboard.accountsCreated' : 'admin.dashboard.accountCreated') | translate }}
          </p>
          @if (kpis.arrivals.length > 0) {
            <p data-testid="kpi-arrivals">
              {{ 'admin.dashboard.arrived' | translate }}
              @for (a of kpis.arrivals; track a.source; let last = $last) {
                <span class="kpi-number">{{ a.count }}</span>
                {{ sourceKey(a.source) ? (sourceKey(a.source)! | translate) : a.source }}@if (!last) { · }
              }
            </p>
          }
          @if (kpis.completedCount > 0) {
            <p data-testid="kpi-loyalty">
              {{ 'admin.dashboard.amongFinishers' | translate }}
              <span class="kpi-number">{{ kpis.completedCount - kpis.firstTimeFinishersCount }}</span>
              {{ 'admin.dashboard.regulars' | translate }} ·
              <span class="kpi-number">{{ kpis.firstTimeFinishersCount }}</span>
              {{ (kpis.firstTimeFinishersCount > 1 ? 'admin.dashboard.newcomers' : 'admin.dashboard.newcomer') | translate }}
            </p>
          }
          <p class="lg:col-span-2" data-testid="kpi-frozen">
            @if (frozen()) {
              @if (computedAt(); as at) { {{ 'admin.dashboard.frozenAt' | translate: { date: (at | date: 'dd/MM HH:mm') } }} } @else { {{ 'admin.dashboard.frozen' | translate }} }
            } @else {
              {{ 'admin.dashboard.live' | translate }}
            }
          </p>
        </div>
      }
    } @else {
      <p class="text-sm text-center" style="color:var(--text-muted)">{{ 'admin.dashboard.noChallengeForDay' | translate }}</p>
    }
  `,
  styles: `
    .kpi-number { font-weight: 600; font-variant-numeric: tabular-nums; color: var(--text-hi); }
  `,
})
export class DashboardKpisComponent {
  readonly kpis = input.required<DayKpis | null>();
  /** Le détail est déplié d'office (PC) ou replié (téléphone) ; un clic garde le choix jusqu'au prochain changement de cette valeur. */
  readonly openByDefault = input(false);
  protected readonly detailsOpen = linkedSignal(() => this.openByDefault());

  /** Les chiffres viennent de la photo figée (J-2 et avant) ; sinon ils sont calculés en direct. */
  readonly frozen = input(false);
  /** Quand la photo a été figée (instant ISO), s'il est connu. */
  readonly computedAt = input<string | null>(null);

  protected readonly funnel = computed(() => {
    const kpis = this.kpis();
    return kpis ? dayFunnel(kpis) : null;
  });
  protected readonly sourceKey = sourceLabelKey;
}
