import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ChallengeStats } from '../../../domain/challenge';
import { ChallengeTableComponent } from '../challenge-table/challenge-table.component';

/**
 * « Les défis de <mois> » : une carte avec ‹ › pour changer de mois et le tableau des défis du mois. Un toucher sur une ligne annonce le
 * défi : la page ouvre Jour sur ce jour. Purement présentationnel : le mois et ses défis viennent de la page.
 */
@Component({
  selector: 'app-challenge-month',
  imports: [TranslatePipe, ChallengeTableComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rounded-(--radius-card) p-4 flex flex-col gap-3" style="background:var(--bg-surface)" data-testid="month-challenges">
      <div class="flex items-center justify-between gap-2">
        <button type="button" (click)="previous.emit()" [disabled]="!canGoToPrevious()" [attr.aria-label]="'admin.challenges.previousMonth' | translate"
          class="w-11 h-11 flex items-center justify-center rounded-lg text-sm disabled:opacity-30 disabled:cursor-not-allowed touch-manipulation"
          style="background:var(--bg-inactive);color:var(--text-hi)" data-testid="month-previous">‹</button>
        <h2 class="text-sm font-semibold text-center" style="color:var(--text-hi)" data-testid="month-label">{{ 'admin.game.monthChallenges' | translate: { month: label() } }}</h2>
        <button type="button" (click)="next.emit()" [disabled]="!canGoToNext()" [attr.aria-label]="'admin.challenges.nextMonth' | translate"
          class="w-11 h-11 flex items-center justify-center rounded-lg text-sm disabled:opacity-30 disabled:cursor-not-allowed touch-manipulation"
          style="background:var(--bg-inactive);color:var(--text-hi)" data-testid="month-next">›</button>
      </div>
      @if (loading()) {
        <p class="text-sm" style="color:var(--text-muted)" data-testid="month-loading">{{ 'admin.game.monthLoading' | translate }}</p>
      } @else if (challenges().length === 0) {
        <p class="text-sm" style="color:var(--text-muted)" data-testid="month-empty">{{ 'admin.game.monthEmpty' | translate }}</p>
      } @else {
        <p class="text-xs" style="color:var(--text-muted)">{{ 'admin.game.monthHint' | translate }}</p>
        <div class="overflow-x-auto">
          <app-challenge-table class="block min-w-[21rem]" [challenges]="challenges()" (selectChallenge)="challengePicked.emit($event)" />
        </div>
      }
    </div>
  `,
})
export class ChallengeMonthComponent {
  /** Le mois affiché, en toutes lettres (« Novembre 2026 »). */
  readonly label = input.required<string>();
  readonly challenges = input.required<readonly ChallengeStats[]>();
  readonly canGoToPrevious = input(false);
  readonly canGoToNext = input(false);
  /** Les défis du mois sont en cours de lecture. */
  readonly loading = input(false);
  readonly previous = output<void>();
  readonly next = output<void>();
  /** L'identifiant du défi choisi dans le tableau. */
  readonly challengePicked = output<number>();
}
