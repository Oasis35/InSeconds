import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { formatMonth, monthOf } from '../../../domain/challenge';
import { addDays, calendarCells, monthsBetween, shiftCalendarMonth } from '../../../domain/dashboard';

const WEEKDAYS_FR = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const WEEKDAYS_EN = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const KEY_STEPS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

/**
 * La grille d'un mois, pour le sélecteur de jour : ‹ › changent de mois, le nom du mois ouvre la liste des mois (saut direct), tout jour entre
 * `minDay` et `maxDay` se choisit, les autres sont grisés. Aucune teinte selon le score. Clavier : flèches (± 1 jour, ± 7 jours), Début et
 * Fin du mois. Il s'ouvre sur le mois du jour affiché. Purement présentationnel.
 */
@Component({
  selector: 'app-dashboard-day-calendar',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rounded-(--radius-card) p-2 flex flex-col gap-2" style="background:var(--bg-surface-2);border:1px solid var(--border-medium)" data-testid="day-calendar">
      <div class="flex items-center justify-between gap-2">
        <button type="button" (click)="month.set(shift(-1))" [disabled]="!hasEarlier()" [attr.aria-label]="'admin.challenges.previousMonth' | translate"
          class="w-11 h-11 shrink-0 flex items-center justify-center rounded-(--radius-button) text-sm disabled:opacity-30 disabled:cursor-not-allowed"
          style="background:var(--bg-inactive);color:var(--text-hi)" data-testid="calendar-previous">‹</button>
        <button type="button" (click)="monthsOpen.set(!monthsOpen())" [attr.aria-expanded]="monthsOpen()" aria-controls="calendar-months"
          class="min-h-11 px-2 text-sm font-semibold hover:text-(--text-hi)" style="color:var(--text-hi)" data-testid="calendar-month">
          {{ label() }} <span aria-hidden="true">{{ monthsOpen() ? '▴' : '▾' }}</span>
        </button>
        <button type="button" (click)="month.set(shift(1))" [disabled]="!hasLater()" [attr.aria-label]="'admin.challenges.nextMonth' | translate"
          class="w-11 h-11 shrink-0 flex items-center justify-center rounded-(--radius-button) text-sm disabled:opacity-30 disabled:cursor-not-allowed"
          style="background:var(--bg-inactive);color:var(--text-hi)" data-testid="calendar-next">›</button>
      </div>
      @if (monthsOpen()) {
        <div id="calendar-months" class="grid grid-cols-3 gap-1" data-testid="calendar-months">
          @for (m of months(); track m) {
            <button type="button" (click)="pickMonth(m)" [attr.aria-pressed]="m === month()"
              class="min-h-11 rounded-(--radius-button) text-sm first-letter:uppercase" data-testid="calendar-month-option"
              [style.background]="m === month() ? 'var(--bg-inactive)' : 'transparent'" style="color:var(--text-hi)">{{ shortLabel(m) }}</button>
          }
        </div>
      } @else {
        <div class="grid grid-cols-7 gap-0.5 text-center text-xs" role="group" [attr.aria-label]="label()" (keydown)="onKey($event)">
          @for (d of weekdays(); track $index) {
            <span class="text-xs" style="color:var(--text-muted)" aria-hidden="true">{{ d }}</span>
          }
          @for (cell of cells(); track $index) {
            @if (cell.day === null) {
              <span></span>
            } @else if (cell.selectable) {
              <button type="button" (click)="daySelected.emit(cell.day)" [attr.aria-pressed]="cell.day === selectedDay()"
                [attr.aria-label]="dayLabel(cell.day)" [attr.data-day]="cell.day" [tabindex]="cell.day === tabStop() ? 0 : -1"
                class="min-h-11 rounded-(--radius-button) tabular-nums" data-testid="calendar-day"
                [style.background]="'var(--bg-inactive)'"
                [style.box-shadow]="cell.day === selectedDay() ? 'inset 0 0 0 2px var(--color-accent-3)' : null"
                style="color:var(--text-hi)">{{ cell.dayOfMonth }}</button>
            } @else {
              <span class="min-h-11 flex items-center justify-center tabular-nums" style="color:var(--text-faint);opacity:0.5" aria-hidden="true" data-testid="calendar-day-empty">{{ cell.dayOfMonth }}</span>
            }
          }
        </div>
      }
    </div>
  `,
})
export class DashboardDayCalendarComponent {
  /** Le jour affiché (`aaaa-mm-jj`) : mis en avant, et mois d'ouverture. */
  readonly selectedDay = input.required<string | null>();
  /** Le premier jour qu'on peut choisir (le lancement du jeu) et le dernier (aujourd'hui), inclus. */
  readonly minDay = input.required<string>();
  readonly maxDay = input.required<string>();
  readonly locale = input.required<string>();

  readonly daySelected = output<string>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly monthsOpen = signal(false);
  /** Le mois affiché : celui du jour choisi, tant qu'on n'a pas tourné la page. */
  protected readonly month = linkedSignal(() => monthOf(this.selectedDay() ?? this.maxDay()));
  protected readonly label = computed(() => formatMonth(this.month(), this.locale()));
  protected readonly cells = computed(() => calendarCells(this.month(), this.minDay(), this.maxDay()));
  protected readonly weekdays = computed(() => (this.locale().startsWith('fr') ? WEEKDAYS_FR : WEEKDAYS_EN));
  protected readonly months = computed(() => monthsBetween(monthOf(this.minDay()), monthOf(this.maxDay())));
  protected readonly hasEarlier = computed(() => monthOf(this.minDay()) < this.month());
  protected readonly hasLater = computed(() => monthOf(this.maxDay()) > this.month());
  /** Le seul jour qui se prend au Tab : le jour choisi s'il est dans le mois, sinon le premier jour du mois. */
  protected readonly tabStop = computed(() => {
    const selected = this.selectedDay();
    const inMonth = this.cells().filter(c => c.selectable).map(c => c.day);
    return selected !== null && inMonth.includes(selected) ? selected : (inMonth[0] ?? null);
  });

  protected shift(delta: 1 | -1): string {
    return shiftCalendarMonth(this.month(), delta);
  }

  protected shortLabel(month: string): string {
    return formatMonth(month, this.locale());
  }

  protected pickMonth(month: string): void {
    this.month.set(month);
    this.monthsOpen.set(false);
  }

  protected dayLabel(day: string): string {
    return new Intl.DateTimeFormat(this.locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
      .format(new Date(`${day}T12:00:00Z`));
  }

  /** Flèches : le jour voisin (le mois suit, dans les bornes) ; Début et Fin : premier et dernier jour du mois. */
  protected onKey(event: KeyboardEvent): void {
    const from = (event.target as HTMLElement | null)?.dataset?.['day'];
    if (!from) return;
    let target: string | null = null;
    if (event.key in KEY_STEPS) target = addDays(from, KEY_STEPS[event.key]);
    else if (event.key === 'Home' || event.key === 'End') {
      const days = this.cells().filter(c => c.selectable).map(c => c.day!);
      target = event.key === 'Home' ? days[0] : days[days.length - 1];
    }
    if (target === null) return;
    event.preventDefault();
    if (target < this.minDay() || target > this.maxDay()) return;
    this.month.set(monthOf(target));
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(`[data-day="${target}"]`)?.focus(), { injector: this.injector });
  }
}
