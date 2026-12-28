import { ApiTestClient } from '../fixtures/api-client';
import { loginAsPlayer } from '../fixtures/player-login';
import { expect, test } from '../fixtures/test';
import { AdminPage } from '../pages/admin.page';

// L'écran « Live » de l'admin : un testeur monte dans le train sur son téléphone, l'admin le voit à bord depuis un autre navigateur.

test.describe('Admin - live', () => {
  test.beforeEach(async ({ api }) => {
    await api.reset();
    await api.setLive(true);
  });

  test.afterAll(async () => {
    await new ApiTestClient().setLive(false);
  });

  test('qui est à bord, la fréquentation et les morceaux à regarder', async ({ page, browser, api }) => {
    const rider = await (await browser.newContext()).newPage();
    const playerId = await loginAsPlayer(rider, 'abord@e2e.test', 'ABordE2E');
    await api.grantPermission(playerId, 'players.tester');
    await rider.goto('/live');
    await rider.getByTestId('live-board-button').click();
    await expect(rider.getByTestId('live-leave')).toBeVisible();

    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await admin.clickTab('Live');

    await expect(page).toHaveURL(/\/admin\/live$/);
    await expect(page.getByTestId('live-aboard-names')).toHaveText('ABordE2E');
    await expect(page.getByTestId('live-closed')).toHaveCount(0);
    await expect(page.getByTestId('today-games')).toBeVisible();
    await expect(page.getByTestId('live-most-missed')).toBeVisible();
    await expect(page.getByTestId('live-least-liked')).toBeVisible();

    await rider.getByTestId('live-leave').click();
    await rider.context().close();
  });
});
