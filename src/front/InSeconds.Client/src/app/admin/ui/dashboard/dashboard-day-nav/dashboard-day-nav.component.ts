import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { formatDayLong, todayUtc } from '../../../domain/dashboard';
import { GAME_LAUNCH_DAY } from '../../../domain/stats';
import { DashboardDayCalendarComponent } from '../dashboard-day-calendar/dashboard-day-calendar.component';

/**
 * Sélecteur de jour de la carte du jour : jour précédent / suivant autour du jour affiché ; un clic sur la date ouvre un popover (la grille du
 * mois, saut de mois) où l'on choisit n'importe quel jour du lancement du jeu à aujourd'hui. Le popover se referme au choix d'un jour, à
 * Échap (le focus revient sur la date) ou à un clic à côté.
 */
@Component({
  selector: 'app-dashboard-day-nav',
  imports: [TranslatePipe, DashboardDayCalendarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'relative flex flex-col gap-3',
    '(document:click)': 'onDocumentClick($event)',
    '(keydown.escape)': 'close()',
  },
  template: `
    <div class="flex items-center justify-between gap-2">
      <button type="button" (click)="previous.emit()" [disabled]="!canGoToPrevious()" [attr.aria-label]="'admin.dashboard.previousDay' | translate" data-testid="day-previous"
        class="w-11 h-11 shrink-0 flex items-center justify-center rounded-(--radius-button) transition-colors text-sm disabled:opacity-30 disabled:cursor-not-allowed"
        style="background:var(--bg-inactive);color:var(--text-hi)">
        ‹
      </button>
      <div class="flex flex-col items-center gap-0.5 flex-1 min-w-0 text-center" data-testid="dashboard-selected-day">
        <button #toggle type="button" (click)="calendarOpen.set(!calendarOpen())" [attr.aria-expanded]="calendarOpen()" aria-haspopup="dialog" data-testid="day-picker-toggle"
          class="font-semibold text-sm truncate max-w-full first-letter:uppercase min-h-11 px-2 hover:text-(--text-hi)" style="color:var(--text-hi)">
          {{ label() }} <span aria-hidden="true">{{ calendarOpen() ? '▴' : '▾' }}</span>
        </button>
        @if (isToday()) {
          <span class="text-xs -mt-2" style="color:var(--text-muted)">{{ 'admin.dashboard.todayLive' | translate }}</span>
        } @else {
          <span class="text-xs -mt-2" style="color:var(--text-muted)">{{ day() }}</span>
        }
      </div>
      <button type="button" (click)="next.emit()" [disabled]="!canGoToNext()" [attr.aria-label]="'admin.dashboard.nextDay' | translate" data-testid="day-next"
        class="w-11 h-11 shrink-0 flex items-center justify-center rounded-(--radius-button) transition-colors text-sm disabled:opacity-30 disabled:cursor-not-allowed"
        style="background:var(--bg-inactive);color:var(--text-hi)">
        ›
      </button>
    </div>
    @if (calendarOpen()) {
      <div class="absolute left-1/2 top-full z-30 mt-1 -translate-x-1/2 w-[min(20rem,calc(100vw-2rem))]" role="dialog" [attr.aria-label]="'admin.dashboard.pickDay' | translate" data-testid="day-popover">
        <app-dashboard-day-calendar [selectedDay]="day()" [minDay]="minDay" [maxDay]="maxDay()" [locale]="locale()" (daySelected)="pick($event)" />
      </div>
    }
  `,
})
export class DashboardDayNavComponent {
  readonly day = input.required<string | null>();
  /** Langue d'affichage du jour (`fr`, `en`). */
  readonly locale = input.required<string>();
  readonly isToday = input(false);
  readonly canGoToPrevious = input(false);
  readonly canGoToNext = input(false);

  readonly daySelected = output<string>();
  readonly previous = output<void>();
  readonly next = output<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly toggle = viewChild.required<ElementRef<HTMLButtonElement>>('toggle');

  protected readonly calendarOpen = signal(false);
  /** Aucun jour avant le lancement du jeu, aucun jour futur. */
  protected readonly minDay = GAME_LAUNCH_DAY;
  protected readonly maxDay = computed(() => todayUtc(new Date()));

  protected pick(day: string): void {
    this.calendarOpen.set(false);
    this.daySelected.emit(day);
  }

  /** Referme le popover ; le focus revient sur la date. */
  protected close(): void {
    if (!this.calendarOpen()) return;
    this.calendarOpen.set(false);
    this.toggle().nativeElement.focus();
  }

  protected onDocumentClick(event: Event): void {
    if (this.calendarOpen() && !this.host.nativeElement.contains(event.target as Node)) this.calendarOpen.set(false);
  }

  protected readonly label = computed(() => {
    const day = this.day();
    return day ? formatDayLong(day, this.locale()) : '';
  });
}
