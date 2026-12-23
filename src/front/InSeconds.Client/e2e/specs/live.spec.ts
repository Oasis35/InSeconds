import { expect } from '@playwright/test';
import { ApiTestClient } from '../fixtures/api-client';
import { loginAsPlayer } from '../fixtures/player-login';
import { test } from '../fixtures/test';
import { BlindRoundPage } from '../pages/blind-round.page';

// Le live (en test) : un testeur monte dans le train depuis l'accueil, joue le morceau qui part, voit le suivant arriver tout seul et reprend son trajet
// après un rechargement. Le train vit dans la mémoire de l'hôte de test : chaque test descend à la fin.

test.describe('Live', () => {
  test.beforeEach(async ({ api }) => {
    await api.reset();
    await api.setLive(true);
  });

  test.afterAll(async () => {
    await new ApiTestClient().setLive(false);
  });

  test('un testeur monte, joue, enchaîne sans rien toucher et reprend après un rechargement', async ({ page, api }) => {
    await page.clock.install({ time: Date.now() });
    const playerId = await loginAsPlayer(page, 'testeur-live@e2e.test', 'TesteurLive');
    await api.grantPermission(playerId, 'players.tester');
    const round = new BlindRoundPage(page);

    await page.goto('/');
    await page.getByTestId('live-entry').click();
    await expect(page).toHaveURL(/\/live$/);
    await page.getByTestId('live-board-button').click();

    // Le train part : la manche du défi, avec le temps qui reste et la place dans le trajet.
    const progress = page.getByTestId('live-progress');
    await expect(progress).toHaveAttribute('data-current', '1', { timeout: 15_000 });
    await expect(page.getByTestId('live-clock')).toBeVisible();
    await round.waitForAutoStart();
    await round.submitEmpty();

    // Seul à bord : le résultat, puis le compte à rebours, et le morceau suivant arrive de lui-même.
    await expect(round.roundScore).toBeVisible();
    await expect(page.getByTestId('live-next')).toBeVisible();
    await expect(progress).toHaveAttribute('data-current', '2', { timeout: 15_000 });
    await expect(round.answerInput).toBeVisible();

    // Page rechargée en plein morceau : « Reprendre » retrouve le même morceau du trajet.
    await page.reload();
    await page.getByTestId('live-board-button').click();
    await expect(progress).toHaveAttribute('data-current', '2');
    await expect(round.answerInput).toBeVisible();

    await page.getByTestId('live-leave').click();
    await expect(page.getByTestId('live-entry')).toBeVisible();
  });

  test('sans le droit testeur, ni bouton sur l\'accueil ni accès à la page', async ({ page }) => {
    await loginAsPlayer(page, 'joueur-live@e2e.test', 'JoueurLive');

    await page.goto('/live');
    await expect(page.getByTestId('live-not-allowed')).toBeVisible();
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Commencer' })).toBeVisible();
    await expect(page.getByTestId('live-entry')).toHaveCount(0);
  });
});
