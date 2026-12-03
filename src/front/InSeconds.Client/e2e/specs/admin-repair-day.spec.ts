import { test, expect } from '../fixtures/test';
import { AdminPage } from '../pages/admin.page';

// Réparer le défi du jour depuis le menu « ⋯ » de Jour : le générer s'il manque, changer un morceau, tout refaire. Aucune partie n'est jouée ici.

test.describe('Admin - réparer le défi du jour', () => {
  test('défi absent : « Générer le défi maintenant » le tire après confirmation, puis l\'entrée disparaît', async ({ page, api }) => {
    await api.reset({ deleteChallenge: true });
    const admin = new AdminPage(page);
    const repairRead = page.waitForResponse(r => r.url().endsWith('/api/admin/daily/today/repair'));
    await admin.goto();
    await admin.login();
    await repairRead;
    await expect(page.getByTestId('day-card')).toBeVisible();

    await admin.openDayMenu();
    await expect(page.getByTestId('repair-generate')).toBeVisible();
    await expect(page.getByTestId('repair-regenerate')).toHaveCount(0);
    await page.getByTestId('repair-generate').click();
    const generate = page.waitForResponse(r => r.url().endsWith('/api/admin/daily/today/generate'));
    await page.getByTestId('confirm-yes').click();
    expect((await generate).status()).toBe(204);

    await admin.openDayMenu();
    await expect(page.getByTestId('repair-generate')).toHaveCount(0);
    await expect(page.getByTestId('repair-regenerate')).toBeEnabled();
  });

  test('défi présent sans partie : remplacer le morceau 2 après confirmation', async ({ page, api }) => {
    await api.reset();
    await api.generateToday();
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();

    await admin.openDayMenu();
    await page.getByTestId('repair-replace-link').click();
    await expect(page.getByTestId('repair-replace-list')).toBeVisible();
    await expect(page.getByTestId('repair-replace-2')).toBeEnabled();
    await page.getByTestId('repair-replace-2').click();
    const replace = page.waitForResponse(r => r.url().endsWith('/api/admin/daily/today/tracks/2/replace'));
    await page.getByTestId('confirm-yes').click();
    expect((await replace).status()).toBe(204);
    await expect(page.getByTestId('repair-error')).toHaveCount(0);
  });

  test('« Annuler » dans la confirmation ne lance rien', async ({ page, api }) => {
    await api.reset();
    await api.generateToday();
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    let called = false;
    await page.route('**/api/admin/daily/today/regenerate', route => { called = true; return route.continue(); });

    await admin.openDayMenu();
    await page.getByTestId('repair-regenerate').click();
    await page.getByTestId('confirm-no').click();

    await expect(page.getByTestId('confirm-no')).toHaveCount(0);
    expect(called).toBe(false);
  });

  test('un jour passé n\'offre aucune réparation', async ({ page, api }) => {
    await api.reset();
    await api.generateToday();
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await admin.openDay(new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10));

    await admin.openDayMenu();
    await expect(page.getByTestId('recompute-all-link')).toBeVisible();
    await expect(page.getByTestId('repair-generate')).toHaveCount(0);
    await expect(page.getByTestId('repair-regenerate')).toHaveCount(0);
    await expect(page.getByTestId('repair-replace-link')).toHaveCount(0);
  });
});
