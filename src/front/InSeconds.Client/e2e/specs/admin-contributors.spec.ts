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
    // La ligne Contributeurs de la bande dit le vote ; ses totaux s'ouvrent au toucher de la bande.
    await expect(voted.getByTestId('candidate-vote-summary')).toBeVisible();
    await expect(voted.getByTestId('candidate-votes')).toHaveCount(0);
    await voted.getByTestId('candidate-indicators').click();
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
    await page.getByTestId('result-action-vote').click();

    await page.goto('/admin/a-valider');
    await expect(page.getByTestId('candidates-view-vote')).toContainText('1', { timeout: 30_000 });
    await page.getByTestId('candidates-view-vote').click();
    await expect(page.getByTestId('candidate').filter({ hasText: 'E2E Track' })).toBeVisible();
    // Le morceau n'est pas entré au pool : seul le sas l'a reçu.
    await admin.clickTab('Morceaux');
    await expect(page.getByRole('cell', { name: 'E2E Artist', exact: true })).toHaveCount(0);
  });

  test('l\'écran Sources règle les votes : plafond et minimum', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await page.goto('/admin/sources');

    await page.getByTestId('sources-contributors-toggle').click();
    await expect(page.getByTestId('votes-max-open')).toBeVisible({ timeout: 30_000 });

    await page.getByTestId('votes-max-open').fill('30');
    await page.getByTestId('votes-min-votes').fill('5');
    await page.getByTestId('votes-save').click();
    // Le bouton est aussi désactivé pendant l'enregistrement : on attend la valeur côté serveur, pas seulement ce signal.
    await expect(page.getByTestId('votes-save')).toBeDisabled();
    await expect
      .poll(async () => (await page.request.get(`${BASE}/api/admin/catalogue/votes/settings`)).json(), { timeout: 15_000 })
      .toMatchObject({ maxOpen: 30, minVotes: 5 });
  });
});
