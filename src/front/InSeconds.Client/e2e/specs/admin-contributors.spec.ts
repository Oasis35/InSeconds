import { test, expect } from '../fixtures/test';
import { BASE } from '../fixtures/api-client';
import { loginAsPlayer } from '../fixtures/player-login';
import { AdminPage } from '../pages/admin.page';

// Côté admin des contributeurs : le sas dit qui a proposé, la page d'un joueur montre ses contributions, l'écran Sources porte l'interrupteur et
// le plafond. Le contributeur propose par l'API (l'écran « Proposer » a sa spec : `contribution.spec.ts`), puis l'admin prend la main dans le même navigateur.

test.describe('Admin - contributeurs', () => {
  test.beforeEach(async ({ api }) => {
    await api.reseed();
  });

  test('le sas nomme le contributeur, sa page de joueur montre ses propositions', async ({ page, api }) => {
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

    // L'ancienne adresse de sa fiche mène à sa page.
    await page.goto(`/admin/joueurs?joueur=${playerId}`);
    await expect(page.getByTestId('figure-proposed')).toContainText('1', { timeout: 30_000 });
    await expect(page).toHaveURL(new RegExp(`/admin/joueurs/${playerId}$`));
    await page.getByTestId('card-contributions').getByTestId('open-detail').click();
    const section = page.getByTestId('player-contributions');
    await expect(section.getByTestId('contributions-proposed')).toHaveText('1');
    await expect(section.getByTestId('contributions-pending')).toHaveText('1');
    await expect(section.getByTestId('contribution')).toHaveCount(1);
    await expect(section.getByTestId('contribution')).toContainText('E2E Track 6000001');
  });

  test('un compte sans le droit de proposer n\'a pas de carte Contributions', async ({ page }) => {
    const playerId = await loginAsPlayer(page, 'simple@e2e.test', 'Simple');

    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await page.goto(`/admin/joueurs/${playerId}`);

    await expect(page.getByTestId('player-facts')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('card-contributions')).toHaveCount(0);
  });

  test('l\'écran Sources dit l\'état des propositions et mène à la page Réglages, où elles se règlent', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await page.goto('/admin/sources');

    await page.getByTestId('sources-contributors-toggle').click();
    const group = page.getByTestId('sources-group-contributors');
    await expect(group.getByTestId('contributors-week')).toBeVisible({ timeout: 30_000 });
    // Plus d'interrupteur ni de champ : ils sont dans la page Réglages.
    await expect(group.locator('[role="switch"]')).toHaveCount(0);
    await expect(group.locator('input')).toHaveCount(0);

    await group.getByTestId('contributors-settings-link').click();
    await expect(page).toHaveURL(/\/admin\/reglages$/);
    await page.getByTestId('domain-catalogue').click();
    await expect(page.locator('[data-testid="hot-setting"][data-setting="Catalogue:Contributions:Enabled"]')).toBeVisible({ timeout: 30_000 });
  });

  test('le sas soumet un candidat au vote, le filtre « Au vote » le montre avec ses totaux, « Retirer » l\'en sort', async ({ page, api }) => {
    // Un candidat posé directement : l'interrupteur des propositions, réglé par un test voisin, ne doit pas compter ici.
    await api.seedCandidates([{ deezerTrackId: 6000002 }]);

    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await page.goto('/admin/a-valider');
    const row = page.getByTestId('candidate').filter({ hasText: 'E2E Track 6000002' });
    await expect(row).toBeVisible({ timeout: 30_000 });
    await expect(row.getByTestId('candidate-votes')).toHaveCount(0);

    await row.getByTestId('candidate-vote').click();
    await expect(page.getByTestId('candidates-view-vote')).toContainText('1', { timeout: 30_000 });
    await page.getByTestId('candidates-view-vote').click();
    const voted = page.getByTestId('candidate').filter({ hasText: 'E2E Track 6000002' });
    // La ligne dit seulement « Au vote » : la barre et les totaux s'ouvrent au toucher du titre.
    await expect(voted.getByTestId('candidate-vote-short')).toBeVisible();
    await expect(voted.getByTestId('candidate-votes')).toHaveCount(0);
    await voted.getByTestId('candidate-title-toggle').click();
    await expect(voted.getByTestId('candidate-votes')).toBeVisible();
    // Aucune voix : le minimum n'est pas atteint, le résultat reste grisé.
    await expect(voted.getByTestId('candidate-votes')).toHaveAttribute('data-ready', 'false');

    await voted.getByTestId('candidate-withdraw').click();
    await expect(page.getByTestId('candidates-empty')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('candidates-view-vote')).toContainText('0');
  });

  test('la recherche Deezer de Morceaux envoie un résultat au vote : la feuille de choix, puis le sas « Au vote »', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await admin.clickTab('Morceaux');
    await admin.addButton().click();
    await admin.addPanelSearchInput().fill('E2E Track');
    await expect(page.getByText('E2E Artist - E2E Track')).toBeVisible({ timeout: 10_000 });

    await admin.addPanelAddButton().click();
    // Attendre la réponse avant de changer de page : un rechargement coupe la requête en vol.
    const sent = page.waitForResponse(
      response => response.url().includes('/candidates/send-to-vote') && response.request().method() === 'POST',
    );
    await page.getByTestId('result-action-vote').click();
    expect((await sent).ok()).toBeTruthy();

    await page.goto('/admin/a-valider');
    await expect(page.getByTestId('candidates-view-vote')).toContainText('1', { timeout: 30_000 });
    await page.getByTestId('candidates-view-vote').click();
    await expect(page.getByTestId('candidate').filter({ hasText: 'E2E Track' })).toBeVisible();
    // Le morceau n'est pas entré au pool : seul le sas l'a reçu.
    await admin.clickTab('Morceaux');
    await expect(page.getByRole('cell', { name: 'E2E Artist', exact: true })).toHaveCount(0);
  });
});
