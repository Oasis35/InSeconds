import { test, expect } from '../fixtures/test';
import { GamePage } from '../pages/game.page';
import { BlindRoundPage } from '../pages/blind-round.page';

test.describe('Page « Comment ça marche »', () => {
  test.beforeEach(async ({ api }) => {
    await api.reset();
  });

  test('un nouveau visiteur ouvre la page par la tuile de l\'accueil, puis revient au jeu', async ({ page }) => {
    const game = new GamePage(page);
    await game.goto();
    await game.waitForWelcome();

    await page.getByTestId('how-it-works-tile').click();

    await expect(page).toHaveURL(/\/how-it-works$/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const question = page.getByTestId('how-it-works-question').first();
    await question.locator('summary').click();
    await expect(question.locator('p')).toBeVisible();
    await expect(page.getByTestId('how-it-works-question')).toHaveCount(6);

    await page.getByTestId('how-it-works-back').click();
    await expect(page).toHaveURL(/\/$/);
    await game.waitForWelcome();
  });

  test('le pied de page porte « Règles » sur l\'accueil', async ({ page }) => {
    const game = new GamePage(page);
    await game.goto();
    await game.waitForWelcome();

    await page.getByTestId('home-legal-line').locator('a[href="/how-it-works"]').click();

    await expect(page).toHaveURL(/\/how-it-works$/);
  });

  test('une fois une partie terminée, la tuile n\'est plus proposée', async ({ page }) => {
    const game = new GamePage(page);
    const round = new BlindRoundPage(page);
    await game.completeGameThenReload(round);
    await expect(game.alreadyPlayedScreen).toBeVisible();

    await expect(page.getByTestId('how-it-works-tile')).toHaveCount(0);
  });
});
