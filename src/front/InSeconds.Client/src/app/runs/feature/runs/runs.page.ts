import { CHALLENGE_STATUS_SOURCES } from '../../../core/shell/challenge-status';
import { ShellChromeStore } from '../../../core/shell/shell-chrome.store';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, OnInit, afterNextRender, computed, effect, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { SessionStore } from '../../../core/session/session.store';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ErrorReportingService } from '../../../core/errors/error-reporting.service';
import { LanguageService } from '../../../core/i18n/language.service';
import { VersionService } from '../../../core/version/version.service';
import { TrackRoundStore } from '../../../gameplay/data-access/track-round.store';
import { TrackRoundComponent } from '../../../gameplay/feature/track-round/track-round.component';
import { RoundSubmission } from '../../../gameplay/domain/track-round';
import { ConfirmDialogData } from '../../../ui/modal/confirm-dialog.component';
import { LeaveGuard } from '../../../gameplay/feature/leave-guard';
import { ModalService } from '../../../ui/modal/modal.service';
import { enterCard } from '../../../ui/motion/motion';
import { motionReduced } from '../../../ui/motion/reduced-motion';
import { BrandComponent } from '../../../ui/brand/brand.component';
import { InstagramLinkComponent } from '../../../core/shell/instagram-link/instagram-link.component';
import { DecorBackgroundComponent } from '../../../ui/decor-background/decor-background.component';
import { ResumeScreenComponent } from '../../../gameplay/ui/resume-screen/resume-screen.component';
import { RunGameStore } from '../../data-access/run-game.store';
import { RunShare } from '../../data-access/run-share';
import { RunSounds } from '../../data-access/run-sounds';
import { RunPseudoScreenComponent } from '../../ui/run-pseudo-screen/run-pseudo-screen.component';
import { RunComparisonScreenComponent } from '../../ui/run-comparison-screen/run-comparison-screen.component';
import { HomeLegalLineComponent } from '../../../ui/legal-line/home-legal-line.component';
import { RunChallengeBandComponent } from '../../ui/run-challenge-band/run-challenge-band.component';
import { RunFinishComponent } from '../../ui/run-finish/run-finish.component';
import { RunHeaderComponent } from '../../ui/run-header/run-header.component';
import { RunThemeScreenComponent } from '../../ui/run-theme-screen/run-theme-screen.component';
import { RunLinkScreenComponent } from '../../ui/run-link-screen/run-link-screen.component';
import { RunPalierComponent } from '../../ui/run-palier/run-palier.component';
import { RunClockComponent } from '../../ui/run-clock/run-clock.component';
import { RunPileComponent } from '../../ui/run-pile/run-pile.component';
import { RunScoreboardComponent } from '../../ui/run-scoreboard/run-scoreboard.component';
import { RunRevealComponent } from '../../ui/run-reveal/run-reveal.component';
import { RunStatusScreenComponent } from '../../ui/run-status-screen/run-status-screen.component';
import { RunWelcomeScreenComponent } from '../../ui/run-welcome-screen/run-welcome-screen.component';
import { RunWithdrawnCardComponent } from '../../ui/run-withdrawn-card/run-withdrawn-card.component';
import { GroupsStore } from '../../../social/data-access/groups.store';
import { PendingInvite } from '../../../social/data-access/pending-invite';
import { GroupsStripComponent } from '../../../social/feature/groups-strip/groups-strip.component';
import { formatCountdown, timeLeft } from '../../../core/game-day/game-day';
import { RoundDot, RunFinish } from '../../domain/run';
import { RunHitsLineComponent } from '../hits-line/run-hits-line.component';
import { reloadMomentFor } from '../reload-moment';
import { RunShareSheetComponent, RunShareSheetData } from '../share-sheet/run-share-sheet.component';

/**
 * La page du mode Run (`/survie`, et `/survie/<code>` pour le lien d'un ami) : elle affiche l'écran que le `RunGameStore` indique et branche ce qui est propre au navigateur : les fenêtres
 * (abandon, sortie de partie), la fermeture de l'onglet, la nouvelle version du site, le renvoi au jeu du jour sans accès sur invitation. Les stores `RunGameStore` et `TrackRoundStore` sont ceux de
 * cette page ; l'adaptateur de l'API et le lecteur sont fournis par la route.
 */
@Component({
  selector: 'app-runs-page',
  imports: [HomeLegalLineComponent, 
    TranslatePipe, RouterLink, DecorBackgroundComponent, TrackRoundComponent, RunHeaderComponent, RunClockComponent, RunRevealComponent, RunPileComponent, RunScoreboardComponent,
    RunWithdrawnCardComponent, RunFinishComponent, RunChallengeBandComponent, RunWelcomeScreenComponent, RunStatusScreenComponent, ResumeScreenComponent,
    RunLinkScreenComponent, RunThemeScreenComponent, RunPseudoScreenComponent, RunComparisonScreenComponent, RunPalierComponent,
    GroupsStripComponent, RunHitsLineComponent, BrandComponent, InstagramLinkComponent,
  ],
  providers: [RunGameStore, TrackRoundStore, RunShare, RunSounds, GroupsStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './runs.page.html',
  host: { '(window:beforeunload)': 'onBeforeUnload($event)', '(document:visibilitychange)': 'onVisibilityChange()' },
})
export class RunsPage implements OnInit {
  protected readonly store = inject(RunGameStore);
  /** La manche du morceau : sa forme et ses basses pour la réponse dans la carte. */
  protected readonly round = inject(TrackRoundStore);
  protected readonly share = inject(RunShare);

  /** Le jeu flou derrière « Commencer » (V4) : les règles par défaut d'une playlist neuve, la partie réelle les lit dans ses règles figées. */
  protected readonly previewLives: readonly boolean[] = [true, true, true];
  protected readonly previewDots: readonly RoundDot[] = ['current', 'upcoming', 'upcoming'];
  protected readonly previewLadder: readonly number[] = [10, 5, 3, 2, 1, 0.5];
  protected readonly session = inject(SessionStore);
  private readonly router = inject(Router);
  protected readonly language = inject(LanguageService);
  /** Le code de la dernière erreur serveur (`traceId`), affiché sur l'écran d'erreur comme au Daily. */
  protected readonly errorReporting = inject(ErrorReportingService);
  private readonly modal = inject(ModalService);
  private readonly translate = inject(TranslateService);

  /** Le thème d'une manche de la playlist en cours, `null` pour une manche sans thème. */
  /** « Revoir » de la fin de run : la partie dans l'historique. */
  protected readonly reviewLink = computed(() => {
    const sessionId = this.store.session()?.sessionId;
    return sessionId === undefined ? null : `/history/survie/${sessionId}`;
  });

  protected themeOf(round: number): string | null {
    return this.store.session()?.themes.find(t => t.round === round)?.name ?? null;
  }

  private readonly leaveGuard = new LeaveGuard(inject(ModalService));
  /** La manche en cours, dont la carte arrive à chaque nouveau morceau. */
  private readonly card = viewChild(TrackRoundComponent, { read: ElementRef<HTMLElement> });
  /** Le bloc du haut : le total que les points de la réponse rejoignent. */
  protected readonly scoreboard = viewChild(RunScoreboardComponent);
  private readonly route = inject(ActivatedRoute);
  /** Le code du lien ouvert (`/survie/<code>`), vide sur `/survie`. */
  private readonly code = this.route.snapshot.paramMap.get('code');
  private readonly pendingInvite = inject(PendingInvite);
  private readonly injector = inject(Injector);

  protected readonly chrome = inject(ShellChromeStore);
  /** L'écran affiché : l'accueil du mode attend que le flag de la V4 soit lu (pas d'ancien accueil qui change de forme ensuite). */
  protected readonly screen = computed(() => (!this.chrome.survieKnown() && this.store.screen() === 'welcome' ? 'loading' : this.store.screen()));

  /** Les défis que les modes déclarent à la coque : Survie rappelle celui qui reste à jouer sans savoir quel mode le porte. */
  private readonly challenges = inject(CHALLENGE_STATUS_SOURCES);
  /** Le défi à rappeler : le premier qui reste à jouer, sinon le premier déclaré (pour dire « terminé · prochain dans »). */
  protected readonly challenge = computed(() => this.challenges.find(source => this.chrome.challengePending(source.id) === true) ?? this.challenges[0] ?? null);
  protected readonly challengePending = computed(() => {
    const source = this.challenge();
    return source ? this.chrome.challengePending(source.id) : null;
  });

  /** Les secondes avant le prochain défi, pour la bande ; quand elles remontent (un défi neuf), il est à jouer. */
  private tickedId = this.challenges[0]?.id ?? '';
  private readonly secondsLeft = signal(this.challenges[0]?.secondsUntilNext() ?? 0);
  protected readonly timeLeftToNextChallenge = computed(() => timeLeft(this.secondsLeft()));
  protected readonly clock = computed(() => formatCountdown(this.secondsLeft()));

  constructor() {
    const tick = setInterval(() => {
      const source = this.challenge();
      if (!source) return;
      const next = source.secondsUntilNext();
      // Un défi neuf : le temps remonte pour le même défi (changer de défi à rappeler ne compte pas).
      if (source.id === this.tickedId && next > this.secondsLeft()) this.chrome.setChallengePending(source.id, true);
      this.tickedId = source.id;
      this.secondsLeft.set(next);
    }, 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(tick));
    const chrome = this.chrome;
    effect(() => {
      // La barre ne reste que sur l'accueil, le lien, la fin et la comparaison : jamais au milieu d'un run.
      const screen = this.store.screen();
      chrome.setImmersive(screen === 'playing' || screen === 'theme' || screen === 'palier' || screen === 'pseudo' || screen === 'resume');
    });
    inject(DestroyRef).onDestroy(() => chrome.setImmersive(false));
    // Une nouvelle version du site ne recharge jamais la page en pleine manche (cf. `reloadMomentFor`).
    inject(VersionService).allowReload(() => reloadMomentFor(this.store.screen()), inject(DestroyRef));
    // Si la partie quitte « playing » pendant qu'une confirmation de sortie est ouverte, il n'y a plus de manche à protéger : la navigation continue.
    effect(() => {
      if (this.store.screen() !== 'playing') this.leaveGuard.release();
    });
    // En mouvement réduit (et dans les tests de bout en bout), la partie ne s'enchaîne pas seule : le joueur clique.
    this.store.setAutoAdvance(!motionReduced());
    // Chaque nouveau morceau fait arriver sa carte (la pile a déjà pris la précédente).
    const injector = inject(Injector);
    effect(() => {
      if (this.round.trackId() === null) return;
      afterNextRender(() => {
        // La carte est le premier élément de la manche (son cadre en disposition `inline`).
        const card = this.card()?.nativeElement.firstElementChild;
        if (card instanceof HTMLElement) enterCard(card);
      }, { injector });
    });
    // Sans accès sur invitation, le mode n'a pas d'écran : retour au jeu du jour, sans laisser `/survie` dans l'historique.
    effect(() => {
      if (this.store.screen() === 'access_denied') void this.router.navigateByUrl('/', { replaceUrl: true });
    });
  }

  ngOnInit(): void {
    // Le lien d'une playlist peut aussi inviter dans un groupe (`?group=<code>`) : l'invitation attend la fin de la partie.
    const invite = this.route.snapshot.queryParamMap.get('group');
    if (invite) this.pendingInvite.set(invite);
    void this.initAndAutoStart();
  }

  /**
   * Arrivée par « Jouer » de l'accueil (`?go=1`) : le clic a déjà déverrouillé le son, la partie (ou la reprise) démarre sans second
   * toucher. Le paramètre est retiré de l'adresse ; sans lui (adresse tapée, rechargement), l'écran de départ reste.
   */
  private async initAndAutoStart(): Promise<void> {
    const go = this.route.snapshot.queryParamMap.get('go') === '1';
    await this.store.init(this.code);
    if (!go || this.code) return;
    void this.router.navigate([], { queryParams: { go: null }, queryParamsHandling: 'merge', replaceUrl: true });
    const screen = this.store.screen();
    if (screen === 'welcome' || screen === 'resume') await this.store.begin();
  }

  /** « Défier un ami » : la feuille à trois choix (défier, inviter dans un groupe, ma grille). */
  protected shareFinish(finish: RunFinish): void {
    const data: RunShareSheetData = { finish, lang: this.language.current(), duel: this.store.duel() };
    this.modal.openSheet<void, RunShareSheetData, RunShareSheetComponent>(RunShareSheetComponent, { data, injector: this.injector });
  }

  /** Le crayon de la comparaison : un invité change son pseudo ici, un compte le change dans son profil. */
  protected editPseudo(): void {
    if (this.session.player()?.isGuest) this.store.editPseudo();
    else void this.router.navigateByUrl('/account/profile');
  }

  /** Retour de l'onglet au premier plan : la partie a pu avancer ou finir dans un autre onglet (comme au Daily). */
  protected onVisibilityChange(): void {
    if (document.visibilityState === 'visible') void this.store.refresh();
  }
  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.store.screen() === 'playing') event.preventDefault();
  }

  /** Garde de sortie : en pleine manche, une fenêtre demande confirmation (la partie reste reprenable). */
  canLeave(): boolean | Promise<boolean> {
    if (this.store.screen() !== 'playing') return true;
    const data: ConfirmDialogData = {
      title: this.translate.instant('runs.leave.title'),
      body: this.translate.instant('runs.leave.body'),
      // Confirmer (`true`) laisse partir : « Quitter quand même ». « Continuer à jouer » est l'annulation, qui a le focus (comme au Daily).
      confirmLabel: this.translate.instant('runs.leave.confirm'),
      cancelLabel: this.translate.instant('runs.leave.cancel'),
    };
    return this.leaveGuard.confirm(data);
  }

  protected async confirmAbandon(): Promise<void> {
    const confirmed = await this.modal.confirm({
      title: this.translate.instant('runs.abandon.title'),
      body: this.translate.instant('runs.abandon.body'),
      confirmLabel: this.translate.instant('runs.abandon.confirm'),
      cancelLabel: this.translate.instant('runs.abandon.cancel'),
      tone: 'danger',
    });
    if (confirmed) await this.store.abandon();
  }

  protected onAnswered(submission: RoundSubmission): void {
    void this.store.submit(submission);
  }
}
