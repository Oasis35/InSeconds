import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, computed, inject, input, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PointsPipe } from '../../../ui/format/points.pipe';
import { vibrate } from '../../../ui/motion/haptics';
import { cheer, enterHomeCard, fillBarsInTurn, flare } from '../../../ui/motion/motion';
import { motionReduced } from '../../../ui/motion/reduced-motion';
import { SparkleBurstComponent } from '../../../ui/sparkle-burst/sparkle-burst.component';
import { ScoreDistributionChartComponent } from '../../../ui/score-distribution-chart/score-distribution-chart.component';
import { ButtonComponent } from '../../../ui/button/button.component';
import { ShareButtonComponent } from '../../../gameplay/ui/share-button/share-button.component';
import { TrackResultRow, TrackResultsListComponent } from '../../../gameplay/ui/track-results-list/track-results-list.component';
import { trackBar } from '../../../gameplay/ui/track-results-list/track-bar';
import { DayHighlightComponent } from '../day-highlight/day-highlight.component';
import { DayHistory, DayStats } from '../../domain/daily';
import { verdictOf } from '../../../gameplay/domain/round-result';
import { ScoreVerdict } from '../../../gameplay/domain/verdict';
import { Streak, countsToday, streakMilestoneState } from '../../domain/streak';
import { StreakEventLineComponent } from '../streak-event-line/streak-event-line.component';
import { StreakPillComponent } from '../streak-pill/streak-pill.component';

/**
 * La carte du défi du jour sur l'accueil une fois joué : « Ton score du jour » et le compte à rebours, la partie en petites barres avec
 * « Détail », qui déplie sur place les morceaux (réponses, écoute, stats) puis l'égaliseur « Les scores du jour » (rien de plus sans les stats,
 * piège 41), la série et les gels à droite de cette ligne (en nombres seuls, version `compact` de la pastille), puis l'événement de gel du jour (une ligne cyan, comptes seulement), la phrase du moment fort (sinon « mieux que X % »), « Partager mon score ». Sans cadre. « Partager » est plein tant que rien d'autre n'attend le joueur (`focus`) ;
 * quand une autre carte passe devant, il est en contour.
 */
@Component({
  selector: 'app-home-done-card',
  imports: [TranslatePipe, PointsPipe, SparkleBurstComponent, ButtonComponent, ShareButtonComponent, DayHighlightComponent, StreakPillComponent, StreakEventLineComponent, TrackResultsListComponent, ScoreDistributionChartComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <section class="@container flex flex-col gap-2 pt-1" data-testid="home-done">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <h2 class="text-[13px] font-normal" style="font-family:var(--font-body);color:var(--text-muted)">{{ 'daily.result.yourScore' | translate }}</h2>
          <div class="relative w-fit">
            @if (bursting()) { <app-sparkle-burst pace="quick" [startAfterMs]="150" /> }
            <p data-testid="home-score"
              class="tabular-nums whitespace-nowrap @max-[19rem]:text-[2.15rem]!"
              style="font-family:var(--font-score);font-size:clamp(2.4rem, 12vw, 3rem);font-weight:900;line-height:0.95;letter-spacing:-0.02em;color:var(--text-hi)">{{ score() !== null ? (score() ?? 0 | appPoints) : '-' }}</p>
          </div>
          @if (maxScore() || verdict()) {
            <p class="flex flex-wrap items-baseline gap-x-1.5 mt-0.5 text-[13px] @max-[19rem]:flex-nowrap @max-[19rem]:whitespace-nowrap @max-[19rem]:text-xs text-(--text-muted)">
              @if (verdict(); as word) {
                <span class="text-[15px] @max-[19rem]:text-sm font-semibold text-(--text-hi)" data-testid="home-verdict">{{ 'gameplay.result.verdict.' + word | translate }}</span>
              }
              @if (maxScore(); as max) {
                <span class="tabular-nums" data-testid="home-score-max">{{ 'gameplay.result.outOf' | translate: { max: (max | appPoints) } }}</span>
              }
            </p>
          }
        </div>
        <div class="text-right shrink-0">
          <p class="text-[13px] @max-[19rem]:text-xs text-(--text-muted)">{{ 'daily.result.nextChallenge' | translate }}</p>
          <p class="tabular-nums @max-[19rem]:text-[1.2rem]!" data-testid="countdown"
            style="font-family:var(--font-clock);font-size:1.35rem;font-weight:600;line-height:1.1;color:var(--core-cyan);text-shadow:0 0 2px rgb(var(--rgb-accent-2)),0 0 9px rgb(var(--rgb-accent-2) / 0.6)">{{ countdown() }}</p>
        </div>
      </div>
      <!-- La partie en un coup d'œil, comme le texte partagé ; un toucher déplie les morceaux puis les scores du jour dans la carte. À droite, la série et les gels. -->
      <div class="flex items-center justify-between gap-x-3" data-testid="home-done-summary">
        @if (rows().length) {
          <!-- Un déclencheur de dépliage (barres, libellé, chevron), pas un bouton d'action : hors appButton. -->
          <button type="button" (click)="detailOpen.set(!detailOpen())" [attr.aria-expanded]="detailOpen()" data-testid="tracks-toggle"
            class="flex items-center gap-2 min-h-9 touch-manipulation">
            <span class="flex gap-[3px]" role="img" [attr.aria-label]="'daily.result.yourTracks' | translate: { count: rows().length }">
              @for (row of rows(); track row.position) {
                <span class="w-3 h-1.5 rounded-full" [style.background]="bar(row)" data-testid="track-bar" data-motion="score-bar"></span>
              }
            </span>
            <span class="flex items-center gap-1 text-sm text-(--text-light)">
              {{ (detailOpen() ? 'daily.result.hideTracks' : 'daily.result.showTracks') | translate }}
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                class="transition-transform" [class.rotate-180]="detailOpen()"><path d="M6 9l6 6 6-6" /></svg>
            </span>
          </button>
        }
        <app-streak-pill class="ml-auto" [streak]="shownStreak()" [linked]="linked()" [compact]="true" (open)="openStreak.emit()" />
      </div>
      @if (gelEvent(); as event) {
        <app-streak-event-line [kind]="event" [streak]="streak()?.streak ?? null" [freezesUsed]="freezesUsed()" />
      }
      @if (rows().length && detailOpen()) {
        <div class="-mx-5" style="border-top:1px solid var(--border-medium);border-bottom:1px solid var(--border-medium)" data-testid="home-detail">
          <app-track-results-list [rows]="rows()" [lang]="lang()" />
        </div>
        @if (stats(); as s) {
          <section class="flex flex-col gap-2.5 pt-1" data-testid="home-day-scores">
            <h3 class="text-sm font-semibold" style="font-family:var(--font-body);color:var(--text-hi)">{{ 'daily.result.dayScores' | translate }}</h3>
            <app-score-distribution-chart [stats]="s" [showBetterThan]="false" />
          </section>
        }
      }
      <app-day-highlight class="[&_p]:text-[13px] [&_p]:leading-snug" [rows]="rows()" [betterThanPercent]="betterThanPercent()" [history]="history()" [yourScore]="score()" />
      @if (score() !== null) {
        <app-share-button class="w-full" [variant]="focus() ? 'primary' : 'accent'" [copied]="shareCopied()" [failed]="shareFailed()" [disabled]="!canShare()" (share)="share.emit()" />
        <button appButton variant="neutral" [block]="true" type="button" data-testid="share-story" [disabled]="stats()?.yourScore == null" (click)="shareStory.emit()">
          {{ 'daily.story.button' | translate }}
        </button>
      }
    </section>
  `,
})
export class HomeDoneCardComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    afterNextRender(() => {
      enterHomeCard(this.host.nativeElement);
      fillBarsInTurn(Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('[data-motion="score-bar"]')), 0.3);
      if (this.celebrate()) this.party();
    });
  }

  readonly score = input.required<number | null>();
  /** Le maximum du défi (« / 5 000 ») et le mot du résultat ; vides tant que le défi n'est pas connu. */
  readonly maxScore = input<number | null>(null);
  readonly verdict = input<ScoreVerdict | null>(null);
  readonly rows = input.required<readonly TrackResultRow[]>();
  readonly countdown = input.required<string>();
  /** Le relevé de série et de gels, sous le partage (rien sans série en cours). */
  readonly streak = input<Streak | null>(null);
  readonly linked = input(false);
  /** Compte : l'événement de gel du jour, dit en une ligne sous la série (gel gagné, ou gels qui ont sauvé la série). */
  readonly gelEvent = input<'earned' | 'used' | null>(null);
  readonly freezesUsed = input(0);
  /** « Mieux que X % » quand la partie n'a pas de moment fort ; vide sous 5 joueurs. */
  readonly betterThanPercent = input<number | null>(null);
  /** Ce que l'historique du joueur permet de dire quand les autres joueurs du jour ne suffisent pas. */
  readonly history = input<DayHistory | null>(null);
  /** La carte porte la prochaine action (« Partager » plein) ; faux quand une autre carte passe devant (un seul focus par écran). */
  readonly focus = input(true);
  /** Langue des badges Deezer de la liste des morceaux. */
  readonly lang = input<'fr' | 'en'>('fr');
  /** Les stats du jour, pour l'égaliseur du détail ; sans elles, le détail ne montre que les morceaux. */
  readonly stats = input<DayStats | null>(null);
  readonly canShare = input(true);
  readonly shareCopied = input(false);
  readonly shareFailed = input(false);
  readonly share = output<void>();
  /** « Partager en story » : la page ouvre le choix de l'image. */
  readonly shareStory = output<void>();
  readonly openStreak = output<void>();

  /** La partie vient de finir : le score marque le coup, la flamme prend son jour de plus, une gerbe pour un sans-faute ou un jalon de série. */
  readonly celebrate = input(false);
  /** Le jour de jeu (`aaaa-mm-jj`), pour savoir si la série compte déjà la partie qu'on fête. */
  readonly today = input('');

  /** La flamme n'a pas encore pris le jour qui vient d'être joué (le temps du premier instant de la fête). */
  private readonly beforeFlare = signal(true);
  /** La série compte déjà la partie du jour, et il y en avait une avant : le nombre d'hier se montre un instant, puis celui d'aujourd'hui. */
  private readonly grows = computed(() => {
    const streak = this.streak();
    return this.celebrate() && !motionReduced() && streak !== null && streak.streak > 1 && countsToday(streak, this.today());
  });
  protected readonly shownStreak = computed(() => {
    const streak = this.streak();
    return streak && this.grows() && this.beforeFlare() ? { ...streak, streak: streak.streak - 1 } : streak;
  });
  protected readonly bursting = computed(() => {
    if (!this.celebrate()) return false;
    const rows = this.rows();
    const flawless = rows.length > 0 && rows.every(row => verdictOf(row) === 'all');
    return flawless || streakMilestoneState(this.streak(), this.today()) === 'reached';
  });

  private party(): void {
    const find = (selector: string) => this.host.nativeElement.querySelector<HTMLElement>(selector);
    const score = find('[data-testid="home-score"]');
    if (score) cheer(score);
    if (this.bursting()) vibrate('success');
    const flame = this.grows() ? find('[data-motion="streak-flame"]') : null;
    if (flame) flare(flame, 0.7, () => this.beforeFlare.set(false));
    else this.beforeFlare.set(false);
  }

  protected readonly detailOpen = signal(false);
  protected readonly bar = trackBar;
}
