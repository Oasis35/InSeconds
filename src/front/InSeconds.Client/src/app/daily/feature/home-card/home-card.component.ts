import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, PLATFORM_ID, computed, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ErrorReportingService } from '../../../core/errors/error-reporting.service';
import { LanguageService } from '../../../core/i18n/language.service';
import { secondsUntilMidnightUtc, timeLeft, todayUtc } from '../../../core/game-day/game-day';
import { ShellChromeStore } from '../../../core/shell/shell-chrome.store';
import { ButtonComponent } from '../../../ui/button/button.component';
import { ModalService } from '../../../ui/modal/modal.service';
import { motionReduced } from '../../../ui/motion/reduced-motion';
import { HomeStore } from '../../data-access/home.store';
import { storyData } from '../../domain/story';
import { StorySheetComponent, StorySheetData } from '../story-sheet/story-sheet.component';
import { GuestStreakNotice } from '../../data-access/guest-streak-notice';
import { DayTurnNotice } from '../../data-access/day-turn-notice';
import { WeekReviewNotice } from '../../data-access/week-review-notice';
import { WeekReviewStore } from '../../data-access/week-review.store';
import { isMonday, showWeekCard } from '../../domain/week-review';
import { WeekReviewCardComponent } from '../../ui/week-review-card/week-review-card.component';
import { GameDayTile, formatGameDate, gameDayTile } from '../../domain/archive';
import { DailyGuestTileComponent } from '../../ui/guest-tile/daily-guest-tile.component';
import { GameParadeComponent } from '../../ui/game-parade/game-parade.component';
import { HomeAbandonedCardComponent } from '../../ui/home-abandoned-card/home-abandoned-card.component';
import { HomeChallengeCardComponent } from '../../ui/home-challenge-card/home-challenge-card.component';
import { HomeDoneCardComponent } from '../../ui/home-done-card/home-done-card.component';
import { StatusScreenComponent } from '../../ui/status-screen/status-screen.component';
import { DailyLauncher } from '../daily-shell/daily-launcher';
import { DailyResultView, DailyStartup, StreakSheetOpener } from '../daily-shell/daily-view';

/** Le rythme de la relecture de l'état du jour quand le défi n'est pas encore prêt. */
export const NO_CHALLENGE_REFRESH_MS = 60_000;
const DAY_MS = 86_400_000;

/**
 * La carte du défi du jour sur l'accueil (`/`), posée par `HomePage` du domaine `home` (jeton `HOME_CHALLENGE`, fourni par `DailyShellComponent`) :
 * selon l'écran du jour, la carte du défi (ou de la pause), le résultat (« Détail » déplie les morceaux et les scores du jour dans la carte), la
 * semaine dernière le lundi, la tuile « crée un compte » d'un invité, ou l'écran d'attente, d'absence de défi et d'erreur. Les stores sont ceux de la
 * coquille du jeu du jour : « Commencer » déverrouille le son dans ce toucher et ouvre la manche sur `/daily`, chargée à la demande
 * (`DailyLauncher`) ; l'accueil n'embarque ni le lecteur ni la manche. Les cartes des autres modes, l'en-tête et le pied sont ceux de la page.
 */
@Component({
  selector: 'app-daily-home-card',
  imports: [
    TranslatePipe, RouterLink, ButtonComponent, HomeChallengeCardComponent, HomeDoneCardComponent, DailyGuestTileComponent, GameParadeComponent, HomeAbandonedCardComponent,
    StatusScreenComponent, WeekReviewCardComponent,
  ],
  providers: [WeekReviewStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Sans boîte propre : les blocs de la carte sont les enfants de la colonne de la page, comme avant son découpage.
  host: { class: 'contents', '(document:visibilitychange)': 'wake()' },
  template: `
    @if (parading()) { <app-game-parade [rows]="result.rows()" (landed)="landed()" (closed)="parading.set(false)" /> }
    @switch (screen()) {
      @case ('welcome') {
        <div class="screen-enter flex flex-col gap-3" data-testid="home-v4">
          <app-home-challenge-card
            [dateLabel]="dateLabel()"
            [dayTile]="dayTile()"
            [previousTile]="previousTile()"
            [today]="today()"
            [trackCount]="store.peekTracksCount()"
            [streak]="store.pillStreak()"
            [bestScore]="store.bestScore()"
            [yesterdayMedian]="store.yesterdayMedian()"
            [recap]="store.recap()"
            [remaining]="remaining()"
            [firstGame]="store.firstGame()"
            [adminLocked]="store.today()?.state === 'admin_locked'"
            [linked]="store.linked()"
            (startGame)="launcher.start()"
            (openStreak)="streakSheet.open()" />
          <!-- « Créer un compte » d'un invité : la tuile juste dessous, seulement s'il a déjà joué ou perdu une série. -->
          @if (weekCard(); as week) {
            <app-week-review-card class="mt-6" [review]="week" [lang]="language.current()" [compact]="true" (closed)="closeWeekCard(week.weekStart)" />
          }
          @if (store.guestTile(); as tile) {
            <app-daily-guest-tile class="mt-6" [kind]="tile" [streak]="tile === 'lost' ? (store.lostStreak() ?? 0) : store.toastStreak()" (dismissed)="dismissGuestTile()" />
          }
        </div>
      }
      @case ('resume_prompt') {
        <div class="screen-enter flex flex-col gap-3" data-testid="home-v4">
          <app-home-challenge-card
            [dateLabel]="dateLabel()"
            [dayTile]="dayTile()"
            [trackCount]="store.peekTracksCount()"
            [streak]="store.pillStreak()"
            [linked]="store.linked()"
            [completedCount]="store.peekCompletedCount()"
            [abandonLoading]="store.abandonLoading()"
            (startGame)="launcher.start()"
            (abandon)="confirmAbandonFromResume()"
            (openStreak)="streakSheet.open()" />
          @if (!store.linked()) {
            <a appButton variant="neutral" [block]="true" routerLink="/account/login" data-testid="home-login">{{ 'gameplay.resume.loginCta' | translate }}</a>
          }
        </div>
      }
      @case ('already_played') {
        <div class="screen-enter flex flex-col gap-3" data-testid="home-v4" data-fresh="false">
          @if (store.abandoned()) {
            <app-home-abandoned-card [countdown]="store.countdown()" [score]="store.stats()?.abandonedScore ?? null" [pending]="store.stats() === null" [rows]="result.rows()" [lang]="language.current()" />
          } @else {
            <app-home-done-card
              [maxScore]="store.maxScore()"
              [verdict]="store.dayVerdict()"
              [score]="store.stats()?.yourScore ?? null"
              [rows]="result.rows()"
              [countdown]="store.countdown()"
              [betterThanPercent]="store.stats()?.betterThanPercent ?? null"
              [history]="store.stats()?.history ?? null"
              [stats]="store.stats()"
              [focus]="!leading()"
              [lang]="language.current()"
              [streak]="store.pillStreak()"
              [linked]="store.linked()"
              [gelEvent]="store.toasts().gelEarned ? 'earned' : store.toasts().gelUsed ? 'used' : null"
              [freezesUsed]="store.freezesUsed()"
              (openStreak)="streakSheet.open()"
              [shareCopied]="result.copied()"
              [shareFailed]="result.failed()"
              [canShare]="store.stats()?.yourScore != null"
              (share)="result.share()"
              (shareStory)="openStory()" />
          }
          @if (weekCard(); as week) {
            <app-week-review-card class="mt-6" [review]="week" [lang]="language.current()" [compact]="true" (closed)="closeWeekCard(week.weekStart)" />
          }
          @if (store.guestTile(); as tile) {
            <app-daily-guest-tile class="mt-6" [kind]="tile" [streak]="tile === 'lost' ? (store.lostStreak() ?? 0) : store.toastStreak()" (dismissed)="dismissGuestTile()" />
          }
        </div>
      }
      @case ('done') {
        <div class="screen-enter flex flex-col gap-3" data-testid="home-v4" data-fresh="true">
          @if (!chrome.finale()) {
            <app-home-done-card
              [celebrate]="celebrate()"
              [today]="today()"
              [maxScore]="store.maxScore()"
              [verdict]="store.dayVerdict()"
              [score]="result.displayedTotal()"
              [rows]="result.rows()"
              [countdown]="store.countdown()"
              [betterThanPercent]="store.stats()?.betterThanPercent ?? null"
              [history]="store.stats()?.history ?? null"
              [stats]="store.stats()"
              [focus]="!leading()"
              [lang]="language.current()"
              [streak]="store.pillStreak()"
              [linked]="store.linked()"
              [gelEvent]="store.toasts().gelEarned ? 'earned' : store.toasts().gelUsed ? 'used' : null"
              [freezesUsed]="store.freezesUsed()"
              (openStreak)="streakSheet.open()"
              [shareCopied]="result.copied()"
              [shareFailed]="result.failed()"
              [canShare]="store.canShare()"
              (share)="result.share()"
              (shareStory)="openStory()" />
          }
          @if (weekCard(); as week) {
            <app-week-review-card class="mt-6" [review]="week" [lang]="language.current()" [compact]="true" (closed)="closeWeekCard(week.weekStart)" />
          }
          @if (store.guestTile(); as tile) {
            <app-daily-guest-tile class="mt-6" [kind]="tile" [streak]="tile === 'lost' ? (store.lostStreak() ?? 0) : store.toastStreak()" (dismissed)="dismissGuestTile()" />
          }
        </div>
      }
      @case ('no_challenge') {
        <app-status-screen titleKey="daily.noChallenge.title" bodyKey="daily.noChallenge.body" retryKey="daily.noChallenge.refresh" (retry)="retryNoChallenge()" />
      }
      @case ('error') {
        <app-status-screen titleKey="daily.error.title" bodyKey="daily.error.body" [errorCode]="errorReporting.lastErrorCode()" (retry)="startup.run()" />
      }
      @default {
        <!-- Prérendu seulement : le texte que lisent les moteurs de recherche et les lecteurs d'écran, avant que le navigateur ne charge l'état du joueur. -->
        @if (!isBrowser) {
          <p class="sr-only">{{ 'daily.common.seoTitle' | translate }}</p>
          <p class="sr-only">{{ 'daily.common.seoBody' | translate }}</p>
        }
        <div class="flex-1 flex items-center justify-center">
          <p class="text-sm animate-pulse text-(--text-faint)">{{ 'daily.common.loading' | translate }}</p>
        </div>
      }
    }
  `,
})
export class DailyHomeCardComponent implements OnInit {
  protected readonly store = inject(HomeStore);
  protected readonly chrome = inject(ShellChromeStore);
  protected readonly launcher = inject(DailyLauncher);
  protected readonly language = inject(LanguageService);
  protected readonly errorReporting = inject(ErrorReportingService);
  protected readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  protected readonly streakSheet = inject(StreakSheetOpener);
  protected readonly result = inject(DailyResultView);
  protected readonly startup = inject(DailyStartup);
  private readonly modal = inject(ModalService);
  private readonly translate = inject(TranslateService);
  private readonly guestNotice = inject(GuestStreakNotice);
  private readonly dayTurn = inject(DayTurnNotice);
  private readonly weekStore = inject(WeekReviewStore);
  private readonly weekNotice = inject(WeekReviewNotice);
  /** Une carte de tête d'un autre mode est posée au-dessus (la page le dit) : le résultat n'est plus la tuile du moment. */
  readonly leading = input(false);
  private readonly dismissedWeek = signal<string | null>(this.weekNotice.dismissedWeek());

  /**
   * L'écran affiché : celui du jeu du jour, ou le chargement pendant que la manche s'ouvre (le temps de son code et de la création de la
   * partie), comme avant la séparation des deux pages.
   */
  protected readonly screen = computed(() => (this.launcher.starting() ? 'loading' : this.store.screen()));

  /** L'heure de la dernière fois où la page s'est montrée : l'appli rouverte le lendemain change de jour. */
  private readonly now = signal(new Date());
  protected readonly today = computed(() => todayUtc(this.now()));
  protected readonly dateLabel = computed(() => formatGameDate(this.today(), this.language.current(), 'weekday'));
  /** La tuile du jour de la carte du défi : « ven. » et « 18 ». */
  protected readonly dayTile = computed(() => gameDayTile(this.today(), this.language.current()));
  /** Première ouverture du jour de jeu sur ce navigateur : la tuile part d'hier. */
  protected readonly previousTile = signal(this.yesterdayIfDue());
  /** Le temps qu'il reste pour jouer le défi, en cyan dans la ligne d'état de la carte (« 6 h restantes »). */
  protected readonly remaining = computed(() => timeLeft(secondsUntilMidnightUtc(this.now())));

  /** On arrive de la manche, la partie finie : la fête se joue cette fois seulement (jamais en mouvement réduit). */
  protected readonly celebrate = signal(false);
  /** Les pochettes défilent devant la page (jusqu'à son effacement) ; la carte du résultat attend `chrome.finale` pour arriver. */
  protected readonly parading = signal(false);

  /** « La semaine dernière » : le lundi seulement, pour un compte qui a joué la semaine passée et n'a pas fermé la carte. */
  protected readonly weekCard = computed(() => {
    const review = this.weekStore.review();
    const shown = showWeekCard({ linked: this.store.linked(), today: this.today(), review, dismissedWeek: this.dismissedWeek() });
    return shown ? review : null;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.chrome.setFinale(false));
    // Le code de la manche se télécharge en tâche de fond dès qu'il y a une partie à lancer ou à reprendre : le clic ne l'attend pas.
    effect(() => {
      const screen = this.store.screen();
      if (screen === 'welcome' || screen === 'resume_prompt') this.launcher.prefetch();
    });
    // La date a tourné pour aujourd'hui dès que la carte du défi s'est montrée ; une fois partie, elle ne tourne plus en revenant.
    let shown = false;
    effect(() => {
      const showing = this.screen() === 'welcome';
      if (showing) this.dayTurn.remember(this.today());
      else if (shown) this.previousTile.set(null);
      shown = showing;
    });
    // Sans défi, la carte relit l'état du jour toutes les minutes : le défi paraît dès qu'il est prêt, sans rien demander au joueur.
    effect(onCleanup => {
      if (this.store.screen() !== 'no_challenge' || !this.isBrowser) return;
      const timer = setInterval(() => this.store.refresh(), NO_CHALLENGE_REFRESH_MS);
      onCleanup(() => clearInterval(timer));
    });
    // Le lundi, un compte lit le bilan de la semaine dernière (une fois) ; les autres jours, aucune requête.
    effect(() => {
      if (this.store.linked() && isMonday(this.today())) void this.weekStore.load();
    });
  }

  private yesterdayIfDue(): GameDayTile | null {
    const day = this.today();
    return this.dayTurn.due(day) ? gameDayTile(todayUtc(new Date(Date.parse(day) - DAY_MS)), this.language.current()) : null;
  }

  /** La page revient au premier plan : le temps restant se remet à l'heure et, si le jour a changé, la date tourne. */
  protected wake(): void {
    if (document.visibilityState !== 'visible') return;
    const before = this.today();
    this.now.set(new Date());
    if (this.today() !== before) this.previousTile.set(this.yesterdayIfDue());
  }

  /** La croix de la carte : cette semaine ne revient pas (gardé dans le navigateur). */
  protected closeWeekCard(weekStart: string): void {
    this.weekNotice.remember(weekStart);
    this.dismissedWeek.set(weekStart);
  }

  /** Les pochettes ont fini (ou un toucher les a passées) : la carte du résultat arrive, et la carte du groupe fait monter le joueur. */
  protected landed(): void {
    this.chrome.setFinale(false);
  }

  ngOnInit(): void {
    if (this.store.takeCelebration() && !motionReduced()) {
      this.celebrate.set(true);
      this.parading.set(true);
      this.chrome.setFinale(true);
    }
    // On revient de la manche sans l'avoir finie : l'état lu avant la partie est périmé, la carte de reprise vient du serveur.
    if (this.store.stale()) void this.store.init();
  }

  /** « Actualiser » sans défi : relit l'état du jour ; si le défi manque encore, le démarrage de la partie le génère à la volée. */
  protected async retryNoChallenge(): Promise<void> {
    this.launcher.unlock();
    await this.store.init();
    if (this.store.screen() === 'no_challenge') this.launcher.start();
  }

  /** « Partager en story » : le choix parmi les trois images de la partie du jour. */
  protected openStory(): void {
    const stats = this.store.stats();
    const day = this.store.statsDay();
    const story = stats && day && storyData(stats, day);
    if (story) this.modal.openSheet<void, StorySheetData, StorySheetComponent>(StorySheetComponent, { data: { story, lang: this.language.current() } });
  }

  /** La croix de la tuile « crée un compte » : fermée pour de bon, gardée dans le navigateur (règles dans `domain/toasts`). */
  protected dismissGuestTile(): void {
    this.guestNotice.remember(this.store.dismissGuestTile());
  }

  /** Abandonner depuis la carte en pause : la même confirmation que l'ancien écran de reprise (la progression et la série sont perdues). */
  protected async confirmAbandonFromResume(): Promise<void> {
    const confirmed = await this.modal.confirm({
      title: this.translate.instant('gameplay.resume.warningTitle'),
      body: this.translate.instant(this.store.linked() ? 'daily.resume.warningBodyLinked' : 'daily.resume.warningBody'),
      confirmLabel: this.translate.instant('gameplay.resume.confirmAbandon'),
      cancelLabel: this.translate.instant('gameplay.resume.cancelAbandon'),
      tone: 'danger',
    });
    if (confirmed) await this.store.abandonFromResume();
  }
}
