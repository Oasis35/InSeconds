import { expect } from '@playwright/test';
import { ApiTestClient } from '../fixtures/api-client';
import { loginAsPlayer } from '../fixtures/player-login';
import { inSequence } from '../fixtures/sequence';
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

    // Les indices du défi : grisé avant une seconde d'écoute, puis pris au clic, sur le stock de la partie.
    await expect(round.hintLocked).toBeVisible();
    await round.listenUpTo(1);
    await round.hintButton.click();
    await expect(round.hintTaken).toBeVisible();
    await expect(round.hintStock).toHaveAttribute('data-remaining', '1');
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

  test('un trajet entier : le premier record, gardé avec le compte, puis un second trajet à zéro', async ({ page, api }) => {
    test.slow();
    await page.clock.install({ time: Date.now() });
    const playerId = await loginAsPlayer(page, 'testeur-trajet@e2e.test', 'TesteurTrajet');
    await api.grantPermission(playerId, 'players.tester');
    const round = new BlindRoundPage(page);
    const progress = page.getByTestId('live-progress');

    await page.goto('/live');
    await page.getByTestId('live-board-button').click();

    // Le premier morceau trouvé au premier palier, les quatre autres sans réponse.
    await round.waitForAutoStart();
    await round.typeAnswer(await api.liveAnswer());
    await round.submit();
    await expect(round.roundScore).toContainText('1000');
    await inSequence([2, 3, 4, 5], async stop => {
      await expect(progress).toHaveAttribute('data-current', String(stop), { timeout: 15_000 });
      await round.submitEmpty();
      await expect(round.roundScore).toBeVisible();
    });

    await page.getByRole('button', { name: 'Voir le résultat' }).click();
    const end = page.getByTestId('live-ended');
    await expect(end.getByTestId('live-total')).toHaveText(/1.?000/);
    await expect(end.getByTestId('live-record-outcome')).toHaveAttribute('data-kind', 'first');
    await expect(end.getByTestId('live-bar')).toHaveCount(5);

    await page.getByTestId('live-stay').click();
    await expect(progress).toHaveAttribute('data-current', '1', { timeout: 15_000 });
    await expect(progress).toContainText('Total 0');
    await page.getByTestId('live-leave').click();

    await page.goto('/live');
    await expect(page.getByTestId('live-record')).toContainText(/1.?000/);
  });

  test('le bouton ferme l\'accueil, défi à jouer comme défi fait', async ({ page, api }) => {
    const playerId = await loginAsPlayer(page, 'testeur-bouton@e2e.test', 'TesteurBouton');
    await api.grantPermission(playerId, 'players.tester');
    const lastEntry = page.locator('app-home-mode-entries').last().locator(':scope > *').filter({ visible: true });
    const isLast = async () => {
      const entry = await page.getByTestId('live-entry').boundingBox();
      const others = await lastEntry.evaluateAll(els => els.map(el => el.getBoundingClientRect().bottom));
      return entry !== null && Math.max(...others) <= entry.y + entry.height + 1;
    };

    await page.goto('/');
    await expect(page.getByTestId('live-entry')).toBeVisible();
    await expect.poll(isLast).toBe(true);

    await api.completeSessionAs((await page.context().cookies()).map(cookie => `${cookie.name}=${cookie.value}`).join('; '));
    await page.reload();
    await expect(page.locator('app-home-mode-entries[placement="rest"]')).toBeVisible();
    await expect(page.getByTestId('live-entry')).toBeVisible();
    await expect.poll(isLast).toBe(true);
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
