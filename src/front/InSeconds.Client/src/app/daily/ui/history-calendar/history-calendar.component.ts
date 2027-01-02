import { ChangeDetectionStrategy, Component, ElementRef, afterRenderEffect, computed, inject, input, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { BlockTileComponent } from '../../../ui/block-tile/block-tile.component';
import { formatScore, utcDayOf } from '../../../ui/format/day-label';
import { fillCalendar } from '../../../ui/motion/motion';
import { MonthNavComponent } from '../../../ui/history/month-nav.component';
import { CalendarCell, DailyHistory, bestDayOf, calendarWeeks, dayLink } from '../../domain/history';
import { StatRingComponent } from '../stat-ring/stat-ring.component';

const WEEKDAYS: Record<'fr' | 'en', readonly string[]> = {
  fr: ['L', 'M', 'M', 'J', 'V', 'S', 'D'],
  en: ['M', 'T', 'W', 'T', 'F', 'S', 'S'],
};

/**
 * Le calendrier d'un mois de l'historique du défi du jour : le mois et ses flèches derrière la petite tuile « joués 19/23 », une case par jour (lundi en premier), puis ses chiffres du mois en trois anneaux. Une case
 * jouée est teintée d'ambre selon son score (c'est le joueur), un jour manqué est en pointillé, un jour pas fini a un contour ambre en pointillé,
 * aujourd'hui est cerclé ; un jour sans défi est éteint et ne mène nulle part. Chaque case est un vrai lien : les réponses du jour, ou le défi.
 */
@Component({
  selector: 'app-history-calendar',
  imports: [RouterLink, TranslatePipe, MonthNavComponent, StatRingComponent, BlockTileComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="flex flex-col gap-3" data-testid="history-calendar">
      <app-month-nav [month]="history().month" [previous]="history().previousMonth" [next]="history().nextMonth" [lang]="lang()"
        [note]="bestDay() ? ('daily.history.month.bestDay' | translate: { day: bestDay() }) : ('daily.history.month.none' | translate)">
        <app-block-tile [top]="'daily.history.month.tile' | translate" [value]="played()" />
      </app-month-nav>

      <div class="grid grid-cols-7 gap-1 text-center text-xs text-(--text-faint)" aria-hidden="true">
        @for (d of weekdays(); track $index) { <span>{{ d }}</span> }
      </div>
      <div class="grid grid-cols-7 gap-1">
        @for (cell of cells(); track $index) {
          @if (cell === null) {
            <span></span>
          } @else if (cell.link) {
            <a [routerLink]="cell.link" class="day" [attr.data-best]="cell.best ? 'true' : null" [attr.data-state]="cell.state" [attr.data-testid]="'history-day-' + cell.date"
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

      <section class="pt-3.5" [attr.aria-label]="'daily.history.month.title' | translate" data-testid="history-month-stats">
        <ul class="grid grid-cols-3 gap-x-3 min-[375px]:gap-x-[18px] m-0 p-0 list-none">
          <li>
            <app-stat-ring data-testid="history-month-played" [value]="history().monthPlayedCount" [label]="'daily.history.month.played' | translate"
              [sub]="'daily.profile.outOf' | translate: { max: history().monthPublishedCount }" [ratio]="playedRatio()" />
          </li>
          <li>
            <app-stat-ring data-testid="history-month-average" [value]="format(history().monthAverageScore)" [label]="'daily.history.month.average' | translate"
              [sub]="maxScore() ? ('daily.profile.outOf' | translate: { max: format(maxScore()) }) : null" [ratio]="scoreRatio(history().monthAverageScore)" />
          </li>
          <li>
            <app-stat-ring data-testid="history-month-best" [value]="format(history().monthBestScore)" [label]="'daily.history.month.best' | translate"
              [sub]="maxScore() ? ('daily.profile.outOf' | translate: { max: format(maxScore()) }) : null" [ratio]="scoreRatio(history().monthBestScore)"
              [highlight]="history().monthBestScore !== null" />
          </li>
        </ul>
      </section>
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

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly month = computed(() => this.history().month);

  constructor() {
    // Le mois se remplit jour après jour, à l'ouverture et à chaque mois choisi.
    afterRenderEffect(onCleanup => {
      this.month();
      const host = this.host.nativeElement;
      onCleanup(untracked(() => fillCalendar(Array.from(host.querySelectorAll<HTMLElement>('.day')), host.querySelector<HTMLElement>('[data-best]'))));
    });
  }

  protected readonly weekdays = computed(() => WEEKDAYS[this.lang()]);

  /** Le jour de jeu (UTC) : sa case mène au défi, même joué (ses réponses ne sont publiées que demain). */
  private readonly today = utcDayOf(new Date());

  protected readonly cells = computed(() =>
    calendarWeeks(this.history().month, this.history().days).flat().map(cell => (cell === null ? null : this.view(cell))));

  /** Le maximum d'un défi du mois (le plus haut, si les réglages ont changé en cours de mois) ; 0 sans défi. */
  protected readonly maxScore = computed(() => Math.max(0, ...this.history().days.map(d => d.maxPossibleScore)));

  private readonly best = computed(() => bestDayOf(this.history().days));
  /** Le quantième de son meilleur score du mois (« 11 », « 1er »), vide sans partie finie. */
  protected readonly bestDay = computed(() => {
    const best = this.best();
    return best === null ? '' : bestDayText(best, this.lang());
  });

  /** « 19/23 » ; le 1er du mois, avant sa partie, aucun jour ne compte encore : « 0 ». */
  protected readonly played = computed(() => {
    const { monthPlayedCount, monthPublishedCount } = this.history();
    return monthPublishedCount > 0 ? `${monthPlayedCount}/${monthPublishedCount}` : String(monthPlayedCount);
  });

  protected readonly playedRatio = computed(() => {
    const { monthPlayedCount, monthPublishedCount } = this.history();
    return monthPublishedCount > 0 ? monthPlayedCount / monthPublishedCount : 0;
  });

  protected scoreRatio(score: number | null): number {
    return score === null || this.maxScore() <= 0 ? 0 : score / this.maxScore();
  }

  protected format(score: number | null): string {
    return formatScore(score, this.lang());
  }

  private view(cell: CalendarCell) {
    const played = cell.state === 'played';
    return {
      ...cell,
      best: cell.date === this.best(),
      link: dayLink(cell, this.today),
      scoreText: this.format(cell.score),
      background: played ? `rgb(var(--rgb-accent-3) / ${cell.tint})` : null,
      color: textColor(cell),
    };
  }
}

/** « 11 » (« le 11 », « le 1er ») en français, « 11 Dec » en anglais. */
function bestDayText(date: string, lang: 'fr' | 'en'): string {
  if (lang === 'en') return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(date));
  const day = Number(date.slice(8));
  return day === 1 ? '1er' : String(day);
}

/** La couleur du chiffre d'une case : foncé sur un ambre vif, atténué pour un jour pas joué ou pas fini, clair sinon. */
function textColor(cell: CalendarCell): string {
  if (cell.state === 'played' && cell.tint > 0.6) return 'var(--text-on-orange)';
  if (cell.state === 'missed' || cell.state === 'unfinished') return 'var(--text-muted)';
  return 'var(--text-hi)';
}
