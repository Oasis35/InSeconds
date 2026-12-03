import { test, expect } from '../fixtures/test';
import { loginAsPlayer } from '../fixtures/player-login';

// Les contributeurs (droit `catalogue.contribute`, donné par l'admin) : le bouton « Contribuer » de l'en-tête de l'accueil, l'écran « Proposer »
// (recherche Deezer, ▶, « Proposer » qui devient « Reçu ») et la porte fermée aux autres comptes. L'interrupteur des propositions est ouvert dans
// `appsettings.Testing.json` de l'hôte de test.

test.describe('Contributeurs', () => {
  test.beforeEach(async ({ api }) => {
    await api.reseed();
  });

  test("un contributeur voit « Contribuer », cherche un morceau et le propose : « Reçu » est la seule réponse", async ({ page, api }) => {
    const playerId = await loginAsPlayer(page, 'contributeur@e2e.test', 'Contrib');
    await api.grantPermission(playerId, 'catalogue.contribute');

    await page.goto('/');
    await page.getByTestId('header-contribute').click();
    await expect(page).toHaveURL(/\/contribuer$/);

    await page.getByTestId('proposer-query').fill('E2E');
    const row = page.getByTestId('proposer-results').locator('li').first();
    await expect(row).toBeVisible();
    // Aucune pochette (piège 47).
    await expect(page.getByTestId('proposer-results').locator('img')).toHaveCount(0);

    await row.getByTestId('proposer-submit').click();
    await expect(row.getByTestId('proposer-received')).toBeVisible();
    await expect(row.getByTestId('proposer-submit')).toHaveCount(0);
  });

  test("un compte sans le droit ne voit ni le bouton ni l'écran : /contribuer le renvoie à l'accueil", async ({ page }) => {
    await loginAsPlayer(page, 'ordinaire@e2e.test', 'Ordinaire');

    await page.goto('/');
    await expect(page.getByTestId('home')).toBeVisible();
    await expect(page.getByTestId('header-contribute')).toHaveCount(0);

    await page.goto('/contribuer');
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId('proposer-query')).toHaveCount(0);
  });
});
