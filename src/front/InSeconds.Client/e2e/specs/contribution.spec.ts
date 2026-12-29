import { test, expect } from '../fixtures/test';
import { loginAsPlayer } from '../fixtures/player-login';

// Les contributeurs (droit `catalogue.contribute`, donné par l'admin) : l'onglet « Contribuer » de la barre du bas, l'écran « Proposer »
// (recherche Deezer, ▶, « + » qui devient une coche) et la porte fermée aux autres comptes. L'interrupteur des propositions est ouvert dans
// `appsettings.Testing.json` de l'hôte de test.

test.describe('Contributeurs', () => {
  test.beforeEach(async ({ api }) => {
    await api.reseed();
  });

  test("un contributeur voit « Contribuer », cherche un morceau et le propose : la coche est la seule réponse", async ({ page, api }) => {
    const playerId = await loginAsPlayer(page, 'contributeur@e2e.test', 'Contrib');
    await api.grantPermission(playerId, 'catalogue.contribute');

    await page.goto('/');
    // Premier toucher : la popup dit pourquoi cet écran, son bouton y mène. Elle ne revient pas.
    await page.getByTestId('tab-contribute').click();
    await expect(page.getByRole('dialog')).toContainText('Et si ta chanson passait au défi ?');
    await page.getByTestId('welcome-propose').click();
    await expect(page).toHaveURL(/\/contribuer$/);

    await page.getByTestId('proposer-query').fill('E2E');
    const row = page.getByTestId('proposer-results').locator('li').first();
    await expect(row).toBeVisible();
    // Aucune pochette (piège 47).
    await expect(page.getByTestId('proposer-results').locator('img')).toHaveCount(0);

    await row.getByTestId('proposer-submit').click();
    await expect(row.getByTestId('proposer-received')).toBeVisible();
    await expect(row.getByTestId('proposer-submit')).toHaveCount(0);

    // « Tes envois » laisse la place aux résultats pendant la recherche : on l'efface pour le revoir. L'envoi y est, sans statut ; la croix demande
    // confirmation puis annule.
    await page.getByTestId('proposer-query').fill('');
    const proposals = page.getByTestId('proposals-list').locator('li');
    await expect(proposals).toHaveCount(1);
    await proposals.first().getByTestId('proposal-cancel').click();
    await page.getByRole('button', { name: 'Garder' }).click();
    await expect(proposals).toHaveCount(1);
    await proposals.first().getByTestId('proposal-cancel').click();
    await page.getByRole('button', { name: "Annuler l'envoi" }).click();
    await expect(page.getByTestId('proposals')).toHaveCount(0);
    await page.getByTestId('proposer-query').fill('E2E');
    await expect(row.getByTestId('proposer-submit')).toBeVisible();
  });

  test("un compte sans le droit ne voit ni l'onglet ni l'écran : /contribuer le renvoie à l'accueil", async ({ page }) => {
    await loginAsPlayer(page, 'ordinaire@e2e.test', 'Ordinaire');

    await page.goto('/');
    await expect(page.getByTestId('home')).toBeVisible();
    await expect(page.getByTestId('tab-contribute')).toHaveCount(0);

    await page.goto('/contribuer');
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId('proposer-query')).toHaveCount(0);
  });

  test("« À voter » : un point sur l'onglet, un tap vote et passe au suivant, « Changer mon vote » corrige, la fin se dit", async ({ page, api }) => {
    const playerId = await loginAsPlayer(page, 'votant@e2e.test', 'Votant');
    await api.grantPermission(playerId, 'catalogue.contribute');
    await api.openVote([6000001, 6000002]);

    await page.goto('/');
    await expect(page.getByTestId('tab-contribute-dot')).toBeVisible();
    await expect(page.getByTestId('tab-contribute')).toHaveAccessibleName(/2 (à voter|to vote on)/);
    await page.getByTestId('tab-contribute').click();
    await page.getByTestId('welcome-propose').click();
    await page.getByTestId('tab-voter').click();
    await expect(page).toHaveURL(/\/contribuer\/voter$/);
    await expect(page.getByTestId('voter-card')).toBeVisible();
    // Aucune pochette (piège 47), jamais les voix des autres (piège 54).
    await expect(page.locator('img')).toHaveCount(0);
    const firstTitle = await page.getByTestId('voter-title').textContent();

    await page.getByTestId('vote-yes').click();
    await expect(page.getByTestId('voter-title')).not.toHaveText(firstTitle ?? '');
    await expect(page.getByTestId('tab-voter-count')).toHaveText('1');

    await page.getByTestId('voter-change').click();
    await expect(page.getByTestId('voter-title')).toHaveText(firstTitle ?? '');
    await page.getByTestId('vote-no').click();
    await page.getByTestId('vote-unknown').click();

    await expect(page.getByTestId('voter-done')).toBeVisible();
    await expect(page.getByTestId('tab-voter-count')).toHaveCount(0);
    await expect(page.getByTestId('voter-voted').locator('li')).toHaveCount(2);
  });

  test("« À voter » sans morceau au vote : message vide", async ({ page, api }) => {
    const playerId = await loginAsPlayer(page, 'votant-vide@e2e.test', 'Vide');
    await api.grantPermission(playerId, 'catalogue.contribute');

    await page.goto('/contribuer/voter');

    await expect(page.getByTestId('voter-empty')).toBeVisible();
    await expect(page.getByTestId('tab-contribute-dot')).toHaveCount(0);
  });
});
