import { Page, Locator, expect } from '@playwright/test';
import { loginAsPlayer } from '../fixtures/player-login';
import { times } from '../fixtures/sequence';
import { BlindRoundPage } from './blind-round.page';

export class GamePage {
  readonly startButton: Locator;
  readonly noChallengeHeading: Locator;
  readonly alreadyPlayedScreen: Locator;
  readonly abandonedHeading: Locator;
  readonly countdown: Locator;
  readonly doneScreen: Locator;
  readonly shareButton: Locator;
  readonly shareCopiedButton: Locator;
  readonly retryButton: Locator;
  readonly refreshButton: Locator;
  /** « 1 / 5 » : le rang du morceau en cours, lu dans ses attributs (jamais dans le texte français). */
  readonly progress: Locator;
  // Reprise
  readonly resumePromptHeading: Locator;
  readonly resumeButton: Locator;
  readonly abandonButton: Locator;
  readonly abandonConfirmButton: Locator;
  // Confirmation de sortie (guard CanDeactivate)
  readonly leaveConfirmButton: Locator;
  readonly leaveCancelButton: Locator;
  // Overlay « Service indisponible » (backend KO)
  readonly serviceDownHeading: Locator;
  // La partie en barres, qui déplie la liste des morceaux, + pop-up histogramme
  readonly showTracksButton: Locator;
  readonly trackScoreButtons: Locator;
  readonly trackChip: Locator;
  readonly guessTimeChart: Locator;

  constructor(readonly page: Page) {
    this.startButton           = page.getByRole('button', { name: 'Commencer' });
    this.noChallengeHeading    = page.getByText('Le défi du jour arrive');
    // La même carte du défi sur l'accueil juste après la partie (data-fresh="true") et aux visites suivantes (data-fresh="false").
    this.alreadyPlayedScreen   = page.locator('[data-testid="home-v4"][data-fresh="false"]');
    this.abandonedHeading      = page.getByText('Partie abandonnée');
    this.countdown             = page.getByText(/^\d{2}:\d{2}:\d{2}$/);
    this.doneScreen            = page.locator('[data-testid="home-v4"][data-fresh="true"]');
    this.shareButton           = page.getByRole('button', { name: /Partager mon score/i });
    this.shareCopiedButton     = page.getByRole('button', { name: /Copié/i });
    this.retryButton           = page.getByRole('button', { name: 'Réessayer' });
    this.refreshButton         = page.getByRole('button', { name: 'Actualiser' });
    this.progress              = page.getByTestId('daily-progress');
    this.resumePromptHeading   = page.getByRole('heading', { name: 'Partie en pause' });
    this.resumeButton          = page.getByRole('button', { name: 'Reprendre' });
    this.abandonButton         = page.getByRole('button', { name: 'Abandonner', exact: true }).first();
    // Même libellé que le bouton d'ouverture (header en partie) : on cible la confirmation dans son
    // conteneur - panneau de confirmation (CDK) en cours de partie, encart de l'écran de reprise sinon.
    this.abandonConfirmButton  = page.locator('app-confirm-dialog, app-resume-screen')
      .getByRole('button', { name: 'Abandonner', exact: true });
    this.leaveConfirmButton    = page.getByRole('button', { name: 'Quitter quand même' });
    this.leaveCancelButton     = page.getByRole('button', { name: 'Continuer à jouer' });
    this.serviceDownHeading    = page.getByRole('heading', { name: 'Service indisponible' });
    // Le détail des morceaux (et les scores du jour) se déplie dans la carte de l'accueil, par « Détail ».
    this.showTracksButton      = page.getByTestId('tracks-toggle');
    // Le bouton du score porte un aria-label (« Voir la répartition des temps ») qui prime sur le texte « +N ».
    this.trackScoreButtons     = page.locator('app-track-results-list')
      .getByRole('button', { name: /répartition des temps/i });
    this.trackChip             = page.locator('app-track-results-list').getByText(/✓ Artiste|✗ Artiste/).first();
    this.guessTimeChart        = page.getByTestId('guess-time-chart');
  }

  /** Déplie, dans la carte de l'accueil, les morceaux et les scores du jour. */
  async openTrackDetails(): Promise<void> {
    await this.showTracksButton.click();
  }

  /** Démarre et joue les 5 morceaux (réponses vides) jusqu'à l'écran de récap. */
  async playFullGame(round: BlindRoundPage): Promise<void> {
    await this.goto();
    await this.waitForWelcome();
    await this.clickStart();
    await times(5, () => round.playRound(1));
    await this.waitForDone();
  }

  /** `playFullGame` puis recharge → écran already_played. */
  async completeGameThenReload(round: BlindRoundPage): Promise<void> {
    await this.playFullGame(round);
    await this.goto();
  }

  /** Horloge simulée installée, puis écran d'accueil affiché. */
  async openWithFakeClock(): Promise<void> {
    await this.page.clock.install({ time: Date.now() });
    await this.goto();
    await this.waitForWelcome();
  }

  /** `openWithFakeClock` puis démarrage de la partie (premier morceau). */
  async startWithFakeClock(): Promise<void> {
    await this.openWithFakeClock();
    await this.clickStart();
  }

  /** Démarre la partie et écoute le premier morceau jusqu'à `durationSeconds`, champ de réponse prêt. */
  async startFirstRound(round: BlindRoundPage, durationSeconds = 1): Promise<void> {
    await this.startWithFakeClock();
    await round.chooseDuration(durationSeconds);
    await round.waitForAnswerInput();
  }

  /** Joue les `remaining` morceaux restants (réponses vides) jusqu'à l'écran de récap. */
  async finishGame(round: BlindRoundPage, remaining: number): Promise<void> {
    await times(remaining, () => round.playRound(1));
    await this.waitForDone();
  }

  async goto(): Promise<void> {
    await this.page.goto('/');
  }

  /** Se connecte en compte neuf (sans groupe ni partie), puis ouvre l'accueil et attend le bouton « Commencer ». */
  async gotoAsNewPlayer(email: string, pseudo: string): Promise<void> {
    await loginAsPlayer(this.page, email, pseudo);
    await this.goto();
    await this.waitForWelcome();
  }

  /** Le morceau en cours est le n-ième de la partie (« n / 5 »). */
  async expectTrack(position: number): Promise<void> {
    await expect(this.progress).toHaveAttribute('data-current', String(position));
  }

  async waitForWelcome(): Promise<void> {
    await this.startButton.waitFor({ state: 'visible' });
  }

  async clickStart(): Promise<void> {
    await this.startButton.click();
  }

  async waitForDone(): Promise<void> {
    await this.doneScreen.waitFor({ state: 'visible' });
  }

  async waitForResumePrompt(): Promise<void> {
    await this.resumePromptHeading.waitFor({ state: 'visible' });
  }
}
