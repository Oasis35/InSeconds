import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, inject, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { enterHomeCard } from '../../../ui/motion/motion';
import { ButtonComponent } from '../../../ui/button/button.component';
import { PointsPipe } from '../../../ui/format/points.pipe';
import { GameDayTile } from '../../domain/archive';
import { HomeLine, ReturnRecap, VALUE_MARKER, dayVariant, homeLine, splitPhrase } from '../../domain/home-line';
import { Streak, isStreakProtected, pluralKey } from '../../domain/streak';
import { StreakIconComponent } from '../streak-icon/streak-icon.component';
import { StreakPillComponent } from '../streak-pill/streak-pill.component';

/**
 * La carte du défi du jour sur l'accueil de la V4, tant qu'il reste à jouer : la tuile du jour (jour de la semaine et numéro, en ambre : c'est le jour
 * du joueur) à côté de « Blind test du jour » et du nombre de morceaux ; une ligne d'état centrée et discrète (le record du joueur en ambre, sinon la
 * médiane d'hier en violet, puis le temps qu'il reste en cyan) ; une phrase juste au-dessus du bouton, toujours, à laquelle le libellé du bouton répond
 * (la règle pour qui n'a fini aucune partie, la phrase du jour d'un habitué, sinon une phrase simple) ; « Commencer », puis le relevé de série dans la carte.
 * Une partie en pause (`completedCount`) remplace la ligne d'état et la phrase par l'avancement, « Commencer » par « Reprendre », et propose
 * « Abandonner » en lien discret. Le défi à jouer est la prochaine action : contour orange comme le bouton.
 */
@Component({
  selector: 'app-home-challenge-card',
  imports: [TranslatePipe, PointsPipe, ButtonComponent, StreakPillComponent, StreakIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <section class="tube-amber rounded-(--radius-card) px-5 pt-5 pb-3 flex flex-col" data-testid="home-challenge" style="background:var(--bg-surface)">
      <div class="flex items-center gap-3.5">
        @if (dayTile(); as tile) {
          <!-- La tuile du jour : la date en toutes lettres pour les lecteurs d'écran. -->
          <div class="flex size-13 shrink-0 flex-col items-center justify-center rounded-(--radius-button)" role="img" [attr.aria-label]="dateLabel()" data-testid="welcome-date"
            style="border:1px solid rgb(var(--rgb-accent-3) / 0.6);background:rgb(var(--rgb-accent-3) / 0.12);color:var(--color-accent-3)">
            <span class="text-xs leading-none" style="color:var(--text-muted)" aria-hidden="true">{{ tile.weekday }}</span>
            <b class="text-[22px] leading-[1.1] font-extrabold" style="font-family:var(--font-score)" aria-hidden="true">{{ tile.day }}</b>
          </div>
        }
        <div class="min-w-0 text-left">
          <h2 class="text-xl font-extrabold leading-tight" style="font-family:var(--font-display);color:var(--text-hi)">
            {{ (paused() ? 'gameplay.resume.title' : 'daily.welcome.title') | translate: { count: trackCount() } }}
          </h2>
          @if (paused()) {
            <p class="mt-1 text-sm" style="color:var(--text-muted)" data-testid="home-paused-progress">
              {{ progressKey() | translate: { done: completedCount(), total: trackCount() } }}
            </p>
          } @else {
            <p class="mt-1 text-sm" style="color:var(--text-muted)">{{ 'daily.homeCard.tracks' | translate: { count: trackCount() } }}</p>
          }
        </div>
      </div>

      @if (!paused()) {
        @if (hasScore() || remaining()) {
          <!-- Une ligne d'état, centrée et discrète : le record (jamais en gros : un petit score ne se met pas sous le nez de qui l'a) et le temps qu'il reste. -->
          <div class="mt-4 border-t pt-3 text-center text-[15px]" style="border-color:rgb(var(--rgb-text) / 0.1);color:var(--text-muted)" data-testid="home-status">
            @if (bestScore() !== null) {
              <!-- Le record du joueur (ambre : c'est lui) ; jamais le meilleur score des autres, qui découragerait. -->
              <span class="whitespace-nowrap" data-testid="welcome-record">{{ 'daily.welcome.record' | translate }} <b class="font-bold tabular-nums" style="color:var(--color-accent-3)">{{ bestScore() ?? 0 | appPoints }}</b></span>
            } @else if (yesterdayMedian() !== null) {
              <!-- La médiane d'hier (violet : les autres joueurs), pour qui n'a pas encore de record. -->
              <span class="whitespace-nowrap" data-testid="welcome-target">{{ 'daily.homeCard.target' | translate }} <b class="font-bold tabular-nums" style="color:var(--text-indigo)">{{ yesterdayMedian() ?? 0 | appPoints }}</b></span>
            }
            @if (remaining(); as left) {
              @if (hasScore()) {
                <span class="mx-2.5" style="color:rgb(var(--rgb-text) / 0.4)" aria-hidden="true">·</span>
              }
              <!-- Le temps qu'il reste : un compte à rebours, en cyan (le temps), au tube du compte à rebours de la carte du résultat. -->
              <span class="whitespace-nowrap" data-testid="home-remaining">
                <b class="text-[17px] font-semibold tabular-nums" style="font-family:var(--font-clock);color:var(--core-cyan);text-shadow:0 0 2px rgb(var(--rgb-accent-2)),0 0 9px rgb(var(--rgb-accent-2) / 0.6)">{{ (left.unit === 'hours' ? 'daily.homeCard.leftHours' : 'daily.homeCard.leftMinutes') | translate: { n: left.value } }}</b>
                {{ (left.value === 1 ? 'daily.homeCard.left.one' : 'daily.homeCard.left.other') | translate }}
              </span>
            }
          </div>
        }

        <!-- Une phrase juste au-dessus du bouton, toujours : le libellé du bouton lui répond. La phrase du jour d'un habitué, la règle pour qui n'a fini aucune partie, sinon une phrase simple. -->
        @if (line(); as l) {
          @let parts = split(l.phraseKey | translate: { value: marker });
          <p class="mx-auto mt-3.5 max-w-72 text-center text-[18px] font-bold leading-snug" style="color:var(--text-hi)" data-testid="home-line">
            {{ parts.before }}@if (parts.hasValue) {<b class="tabular-nums" style="font-family:var(--font-score)" [style.color]="l.kind === 'below' ? 'var(--text-hi)' : 'var(--color-accent-3)'">{{ l.kind === 'eve' || l.kind === 'week' ? l.value : (l.value | appPoints) }}</b>}{{ parts.after }}
          </p>
        } @else if (firstGame()) {
          <p class="mx-auto mt-3.5 max-w-72 text-center text-base font-bold leading-snug" style="color:var(--text-hi)" data-testid="welcome-how-to">{{ 'daily.homeCard.rule' | translate }}</p>
        } @else {
          <p class="mx-auto mt-3.5 max-w-72 text-center text-[18px] font-bold leading-snug" style="color:var(--text-hi)" data-testid="home-ready">{{ readyKey() | translate }}</p>
        }
      }

      <button appButton type="button" size="lg" [block]="true" [class]="paused() ? 'mt-4' : 'mt-2.5'" (click)="startGame.emit()" data-testid="home-start">
        {{ buttonKey() | translate }}
      </button>
      @if (paused()) {
        <!-- Abandonner : un lien discret, jamais un second bouton (un seul bouton plein par écran). -->
        <button type="button" class="mt-3 self-center min-h-11 px-3 text-sm underline cursor-pointer touch-manipulation disabled:opacity-50"
          style="color:var(--text-light)" [disabled]="abandonLoading()" (click)="abandon.emit()" data-testid="home-abandon">
          {{ 'gameplay.resume.confirmAbandon' | translate }}
        </button>
      }
      <!-- La série sous le bouton qui la fait monter ; un toucher ouvre le panneau de série. -->
      <div class="flex flex-col items-center pt-1">
        <app-streak-pill [streak]="streak()" [linked]="linked()" (open)="openStreak.emit()" />
        @if (isProtected()) {
          <p data-testid="frozen-line" class="flex items-center justify-center gap-1.5 pb-2 text-[13px] leading-normal" style="color:var(--color-accent-2)">
            <app-streak-icon name="snowflake" />
            <span>{{ protectedKey() | translate: { n: streak()?.missedDays } }}</span>
          </p>
        }
      </div>
    </section>
  `,
})
export class HomeChallengeCardComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    afterNextRender(() => enterHomeCard(this.host.nativeElement));
  }

  readonly trackCount = input.required<number>();
  readonly streak = input<Streak | null>(null);
  readonly linked = input.required<boolean>();
  /** Le meilleur score du joueur sur ses parties terminées (vide sans partie terminée). */
  readonly bestScore = input<number | null>(null);
  /** La médiane d'hier, montrée seulement sans record (vide sous 5 joueurs). */
  readonly yesterdayMedian = input<number | null>(null);
  /** Le temps qu'il reste pour jouer le défi, `null` tant qu'il n'est pas calculé. */
  readonly remaining = input<{ readonly unit: 'hours' | 'minutes'; readonly value: number } | null>(null);
  /** De quoi accueillir un habitué (compte avec assez de parties) : la phrase et le libellé du bouton changent. */
  readonly recap = input<ReturnRecap | null>(null);
  /** La date du jour de jeu en toutes lettres : lue par les lecteurs d'écran sur la tuile du jour. */
  readonly dateLabel = input('');
  /** Le jour de la semaine et le numéro du jour de jeu, pour la tuile du jour ; `null` : pas de tuile. */
  readonly dayTile = input<GameDayTile | null>(null);
  /** Les morceaux déjà joués d'une partie en pause ; `null` : pas de partie en cours (la carte propose « Commencer »). */
  readonly completedCount = input<number | null>(null);
  /** Aucune partie finie : la règle en une phrase sous le titre. */
  readonly firstGame = input(false);
  readonly abandonLoading = input(false);
  readonly startGame = output<void>();
  readonly abandon = output<void>();
  readonly openStreak = output<void>();

  protected readonly marker = VALUE_MARKER;
  protected readonly split = splitPhrase;
  /** L'accueil d'un habitué : seulement pour la partie à jouer, jamais pour une partie en pause ni un premier jeu. */
  protected readonly habit = computed(() => this.recap() !== null && !this.paused() && !this.firstGame());
  protected readonly line = computed<HomeLine | null>(() =>
    this.habit() ? homeLine({ recap: this.recap(), bestScore: this.bestScore(), streak: this.streak(), today: this.today() }) : null);
  protected readonly buttonKey = computed(() => {
    if (this.paused()) return 'gameplay.resume.resume';
    const lineKey = this.line()?.buttonKey;
    if (lineKey) return lineKey;
    return this.habit() ? 'daily.homeLine.default' : 'daily.welcome.start';
  });

  /** Le jour de jeu (`aaaa-mm-jj`, UTC). */
  private readonly today = computed(() => new Date().toISOString().slice(0, 10));
  /** Un chiffre à montrer à côté du temps : le record, sinon la médiane d'hier. */
  protected readonly hasScore = computed(() => this.bestScore() !== null || this.yesterdayMedian() !== null);
  /** La phrase simple d'un joueur qui n'a ni règle à lire ni situation à dire : une variante par jour de jeu. */
  protected readonly readyKey = computed(() => `daily.homeCard.ready.${dayVariant(this.today())}`);
  protected readonly paused = computed(() => this.completedCount() !== null);
  protected readonly progressKey = computed(() => `gameplay.resume.progress.${(this.completedCount() ?? 0) <= 1 ? 'one' : 'other'}`);
  protected readonly isProtected = computed(() => isStreakProtected(this.streak(), this.linked()));
  protected readonly protectedKey = computed(() => `daily.streakFreeze.protectedLine.${pluralKey(this.streak()?.missedDays ?? 1)}`);
}
