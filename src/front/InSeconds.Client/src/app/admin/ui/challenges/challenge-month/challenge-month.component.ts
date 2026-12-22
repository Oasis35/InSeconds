import { ChangeDetectionStrategy, Component, ElementRef, computed, input, output, signal, viewChild } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../../ui/button/button.component';
import { ChallengeStats, monthsByYear } from '../../../domain/challenge';
import { ChallengeTableComponent } from '../challenge-table/challenge-table.component';
import { AdminEmptyStateComponent } from '../../load-state/admin-empty-state.component';

/**
 * « Les défis de <mois> » : une carte avec ‹ › pour changer de mois, le nom du mois qui ouvre la grille des mois (rangés par année, saut
 * direct, Échap la referme et rend le focus au nom du mois), et le tableau des défis du mois. Un toucher sur une ligne annonce le défi : la page ouvre Jour sur ce jour.
 * Purement présentationnel : le mois, les mois proposés et les défis viennent de la page.
 */
@Component({
  selector: 'app-challenge-month',
  imports: [AdminEmptyStateComponent, TranslatePipe, ButtonComponent, ChallengeTableComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(keydown.escape)': 'close()' },
  template: `
    <div class="rounded-(--radius-card) p-4 flex flex-col gap-3" style="background:var(--bg-surface)" data-testid="month-challenges">
      <div class="flex items-center justify-between gap-2">
        <button type="button" appButton variant="neutral" size="sm" class="min-h-11 min-w-11" (click)="previous.emit()" [disabled]="!canGoToPrevious()"
          [attr.aria-label]="'admin.challenges.previousMonth' | translate" data-testid="month-previous">‹</button>
        <h2 class="text-sm font-semibold text-center" style="color:var(--text-hi)">
          <button #toggle type="button" class="min-h-11 px-2" (click)="monthsOpen.set(!monthsOpen())" [attr.aria-expanded]="monthsOpen()" aria-controls="history-months" data-testid="month-label">
            {{ 'admin.history.monthChallenges' | translate: { month: label() } }}&nbsp;<span aria-hidden="true">{{ monthsOpen() ? '▴' : '▾' }}</span>
          </button>
        </h2>
        <button type="button" appButton variant="neutral" size="sm" class="min-h-11 min-w-11" (click)="next.emit()" [disabled]="!canGoToNext()"
          [attr.aria-label]="'admin.challenges.nextMonth' | translate" data-testid="month-next">›</button>
      </div>
      @if (monthsOpen()) {
        <div id="history-months" class="flex flex-col gap-2 rounded-(--radius-card) p-2" style="background:var(--bg-surface-2);border:1px solid var(--border-medium)" data-testid="month-grid">
          @for (group of years(); track group.year) {
            <p class="text-xs tabular-nums" style="color:var(--text-muted)" aria-hidden="true">{{ group.year }}</p>
            <div class="grid grid-cols-4 gap-1" role="group" [attr.aria-label]="group.year">
              @for (m of group.months; track m.key) {
                <button type="button" (click)="pick(m.key)" [attr.aria-pressed]="m.key === month()" [attr.data-month]="m.key"
                  class="min-h-11 rounded-(--radius-button) text-sm first-letter:uppercase"
                  [style.box-shadow]="m.key === month() ? 'inset 0 0 0 2px var(--color-accent-3)' : null" style="color:var(--text-hi)">{{ m.name }}</button>
              }
            </div>
          }
        </div>
      }
      @if (loading()) {
        <p class="text-sm" style="color:var(--text-muted)" data-testid="month-loading">{{ 'admin.history.monthLoading' | translate }}</p>
      } @else if (challenges().length === 0) {
        <app-admin-empty-state testId="month-empty" messageKey="admin.history.monthEmpty" />
      } @else {
        <p class="text-xs" style="color:var(--text-muted)">{{ 'admin.history.monthHint' | translate }}</p>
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
  /** Le mois affiché (`aaaa-mm`), mis en avant dans la grille. */
  readonly month = input.required<string>();
  /** Les mois qu'on peut choisir : ceux qui ont un défi. */
  readonly months = input.required<readonly string[]>();
  readonly locale = input.required<string>();
  readonly challenges = input.required<readonly ChallengeStats[]>();
  readonly canGoToPrevious = input(false);
  readonly canGoToNext = input(false);
  /** Les défis du mois sont en cours de lecture. */
  readonly loading = input(false);
  readonly previous = output<void>();
  readonly next = output<void>();
  readonly monthPicked = output<string>();
  /** L'identifiant du défi choisi dans le tableau. */
  readonly challengePicked = output<number>();

  protected readonly monthsOpen = signal(false);
  /** Les mois proposés rangés par année, du plus ancien au plus récent. */
  protected readonly years = computed(() => monthsByYear(this.months(), this.locale()));
  private readonly toggle = viewChild.required<ElementRef<HTMLButtonElement>>('toggle');

  /** Referme la grille et rend le focus au nom du mois ; rien si elle est fermée. */
  protected close(): void {
    if (!this.monthsOpen()) return;
    this.monthsOpen.set(false);
    this.toggle().nativeElement.focus();
  }

  protected pick(month: string): void {
    this.close();
    this.monthPicked.emit(month);
  }
}
