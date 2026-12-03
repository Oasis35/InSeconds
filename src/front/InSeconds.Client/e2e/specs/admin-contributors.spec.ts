import { test, expect } from '../fixtures/test';
import { BASE } from '../fixtures/api-client';
import { loginAsPlayer } from '../fixtures/player-login';
import { AdminPage } from '../pages/admin.page';

// Côté admin des contributeurs : le sas dit qui a proposé, la feuille d'un joueur montre ses contributions, l'écran Sources porte l'interrupteur et
// le plafond. Le contributeur propose par l'API (l'écran « Proposer » a sa spec : `contribution.spec.ts`), puis l'admin prend la main dans le même navigateur.

test.describe('Admin - contributeurs', () => {
  test.beforeEach(async ({ api }) => {
    await api.reseed();
  });

  test('le sas nomme le contributeur, sa feuille de joueur montre ses propositions', async ({ page, api }) => {
    const playerId = await loginAsPlayer(page, 'lucas@e2e.test', 'Lucas');
    await api.grantPermission(playerId, 'catalogue.contribute');
    const proposed = await page.request.post(`${BASE}/api/catalogue/contrib/proposals`, { data: { deezerTrackId: 6000001 } });
    expect(proposed.ok()).toBe(true);

    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await page.goto('/admin/a-valider');
    const row = page.getByTestId('candidate').filter({ hasText: 'E2E Track 6000001' });
    await expect(row).toBeVisible({ timeout: 30_000 });
    await expect(row.getByTestId('candidate-source')).toContainText('Lucas');
    // Un seul compte l'a proposé : pas de « proposé par N ».
    await expect(row.getByTestId('candidate-proposals')).toHaveCount(0);

    await page.goto(`/admin/joueurs?joueur=${playerId}`);
    const section = page.getByTestId('player-contributions');
    await expect(section).toBeVisible({ timeout: 30_000 });
    await expect(section.getByTestId('contributions-proposed')).toHaveText('1');
    await expect(section.getByTestId('contributions-pending')).toHaveText('1');
    await expect(section.getByTestId('contribution')).toHaveCount(1);
    await expect(section.getByTestId('contribution')).toContainText('E2E Track 6000001');
  });

  test('un compte sans le droit de proposer n\'a pas de section Contributions', async ({ page }) => {
    const playerId = await loginAsPlayer(page, 'simple@e2e.test', 'Simple');

    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await page.goto(`/admin/joueurs?joueur=${playerId}`);

    await expect(page.getByTestId('player-facts')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('player-contributions')).toHaveCount(0);
  });

  test('l\'écran Sources ferme les propositions et fixe le plafond du sas', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await page.goto('/admin/sources');

    await page.getByTestId('sources-contributors-toggle').click();
    await expect(page.getByTestId('contributors-enabled')).toHaveAttribute('aria-checked', 'true', { timeout: 30_000 });

    await page.getByTestId('contributors-max-sas').fill('80');
    await page.getByTestId('contributors-save').click();
    await expect(page.getByTestId('contributors-save')).toBeDisabled();

    await page.getByTestId('contributors-enabled').click();
    await expect(page.getByTestId('contributors-enabled')).toHaveAttribute('aria-checked', 'false');
    const settings = (await (await page.request.get(`${BASE}/api/admin/catalogue/contributions/settings`)).json()) as { enabled: boolean; maxSasToTreat: number };
    expect(settings).toMatchObject({ enabled: false, maxSasToTreat: 80 });
  });
});
