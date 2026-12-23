import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { formatScore, utcDayOf } from '../../../ui/format/day-label';
import { MonthNavComponent } from '../../../ui/history/month-nav.component';
import { CalendarCell, DailyHistory, calendarWeeks, dayLink } from '../../domain/history';

const WEEKDAYS: Record<'fr' | 'en', readonly string[]> = {
  fr: ['L', 'M', 'M', 'J', 'V', 'S', 'D'],
  en: ['M', 'T', 'W', 'T', 'F', 'S', 'S'],
};

/**
 * Le calendrier d'un mois de l'historique du défi du jour : ‹ mois ›, une case par jour (lundi en premier), puis les chiffres du mois. Une case
 * jouée est teintée d'ambre selon son score (c'est le joueur), un jour manqué est en pointillé, un jour pas fini a un contour ambre en pointillé,
 * aujourd'hui est cerclé ; un jour sans défi est éteint et ne mène nulle part. Chaque case est un vrai lien : les réponses du jour, ou le défi.
 */
@Component({
  selector: 'app-history-calendar',
  imports: [RouterLink, TranslatePipe, MonthNavComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="flex flex-col gap-3" data-testid="history-calendar">
      <app-month-nav [month]="history().month" [previous]="history().previousMonth" [next]="history().nextMonth" [lang]="lang()" />

      <div class="grid grid-cols-7 gap-1 text-center text-xs text-(--text-faint)" aria-hidden="true">
        @for (d of weekdays(); track $index) { <span>{{ d }}</span> }
      </div>
      <div class="grid grid-cols-7 gap-1">
        @for (cell of cells(); track $index) {
          @if (cell === null) {
            <span></span>
          } @else if (cell.link) {
            <a [routerLink]="cell.link" class="day" [attr.data-state]="cell.state" [attr.data-testid]="'history-day-' + cell.date"
               [style.--cell]="cell.background" [style.color]="cell.color"
               [attr.aria-label]="'daily.history.calendar.' + cell.state | translate: { day: cell.day, score: cell.scoreText }">{{ cell.day }}</a>
          } @else {
            <span class="day day--off" aria-hidden="true">{{ cell.day }}</span>
          }
        }
      </div>

      <div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-(--text-faint)">
        <span class="inline-flex items-center gap-1.5">
          {{ 'daily.history.calendar.legendLess' | translate }}
          <span class="swatch" style="background:rgb(var(--rgb-accent-3) / 0.22)"></span>
          <span class="swatch" style="background:rgb(var(--rgb-accent-3) / 0.55)"></span>
          <span class="swatch" style="background:rgb(var(--rgb-accent-3) / 0.92)"></span>
          {{ 'daily.history.calendar.legendMore' | translate }}
        </span>
        <span class="inline-flex items-center gap-1.5"><span class="swatch" style="border:1px dashed rgb(var(--rgb-accent-3) / 0.7)"></span>{{ 'daily.history.calendar.legendUnfinished' | translate }}</span>
        <span class="inline-flex items-center gap-1.5"><span class="swatch" style="border:1px dashed var(--border-neutral)"></span>{{ 'daily.history.calendar.legendMissed' | translate }}</span>
      </div>

      <dl class="flex flex-wrap gap-x-8 gap-y-2 pt-2 m-0" data-testid="history-month-stats">
        <div>
          <dt class="text-xs text-(--text-muted)">{{ 'daily.history.month.played' | translate }}</dt>
          <dd class="m-0 text-3xl font-extrabold tabular-nums" style="font-family:var(--font-score);color:var(--text-hi)" data-testid="history-month-played">
            {{ history().monthPlayedCount }}<span class="text-sm font-semibold text-(--text-faint)"> / {{ history().monthPublishedCount }}</span>
          </dd>
        </div>
        <div>
          <dt class="text-xs text-(--text-muted)">{{ 'daily.history.month.average' | translate }}</dt>
          <dd class="m-0 font-extrabold tabular-nums" [class]="history().monthAverageScore === null ? 'text-xl' : 'text-3xl'" style="font-family:var(--font-score)"
            [style.color]="history().monthAverageScore === null ? 'var(--text-muted)' : 'var(--text-hi)'" data-testid="history-month-average">{{ format(history().monthAverageScore) }}</dd>
        </div>
        <div>
          <dt class="text-xs text-(--text-muted)">{{ 'daily.history.month.best' | translate }}</dt>
          <dd class="m-0 font-extrabold tabular-nums" [class]="history().monthBestScore === null ? 'text-xl' : 'text-3xl'" style="font-family:var(--font-score)"
            [style.color]="history().monthBestScore === null ? 'var(--text-muted)' : 'var(--color-accent-3)'" data-testid="history-month-best">{{ format(history().monthBestScore) }}</dd>
        </div>
      </dl>
    </section>
  `,
  styles: `
    .day {
      position: relative; isolation: isolate; height: 44px; width: 100%; display: flex; align-items: center; justify-content: center; border-radius: 50%;
      font-family: var(--font-score); font-size: 14px; font-weight: 700; touch-action: manipulation;
    }
    /* La case garde 44 px de haut (cible tactile), le rond est dessiné derrière le chiffre et rétrécit avec la colonne. */
    a.day::before {
      content: ''; position: absolute; z-index: -1; top: 50%; left: 50%; transform: translate(-50%, -50%);
      width: min(100%, 44px); aspect-ratio: 1; box-sizing: border-box; border-radius: 50%; background: var(--cell, transparent);
    }
    a.day[data-state='missed']::before { border: 1px dashed var(--border-neutral); }
    a.day[data-state='unfinished']::before { border: 1px dashed rgb(var(--rgb-accent-3) / 0.7); }
    a.day[data-state='today']::before { border: 2px solid var(--color-accent-3); }
    .day--off { font-family: var(--font-body); font-size: 13px; font-weight: 400; color: var(--text-faint); opacity: 0.5; }
    .swatch { width: 12px; height: 12px; border-radius: 50%; display: inline-block; }
  `,
})
export class HistoryCalendarComponent {
  readonly history = input.required<DailyHistory>();
  readonly lang = input<'fr' | 'en'>('fr');

  protected readonly weekdays = computed(() => WEEKDAYS[this.lang()]);

  /** Le jour de jeu (UTC) : sa case mène au défi, même joué (ses réponses ne sont publiées que demain). */
  private readonly today = utcDayOf(new Date());

  protected readonly cells = computed(() =>
    calendarWeeks(this.history().month, this.history().days).flat().map(cell => (cell === null ? null : this.view(cell))));

  protected format(score: number | null): string {
    return formatScore(score, this.lang());
  }

  private view(cell: CalendarCell) {
    const played = cell.state === 'played';
    return {
      ...cell,
      link: dayLink(cell, this.today),
      scoreText: this.format(cell.score),
      background: played ? `rgb(var(--rgb-accent-3) / ${cell.tint})` : null,
      color: textColor(cell),
    };
  }
}

/** La couleur du chiffre d'une case : foncé sur un ambre vif, atténué pour un jour pas joué ou pas fini, clair sinon. */
function textColor(cell: CalendarCell): string {
  if (cell.state === 'played' && cell.tint > 0.6) return 'var(--text-on-orange)';
  if (cell.state === 'missed' || cell.state === 'unfinished') return 'var(--text-muted)';
  return 'var(--text-hi)';
}
