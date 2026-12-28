import { test, expect } from '../fixtures/test';
import { AdminPage } from '../pages/admin.page';

// La recherche globale de l'admin : le raccourci clavier (PC), un groupe trouvé par son nom, la page du résultat avec sa feuille de détail,
// et Retour qui revient à l'écran d'origine. Le groupe est créé par l'API des joueurs, avec le compte admin des tests.

test.describe('Admin - recherche globale', () => {
  test.beforeEach(async ({ api }) => {
    await api.reset();
  });

  test('Ctrl+K ouvre la recherche, un groupe trouvé ouvre sa feuille, Retour revient', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    const created = await page.request.post('/api/social/groups', { data: { name: 'Les copains' } });
    expect(created.ok(), 'création du groupe').toBe(true);
    const origin = page.url();

    await page.keyboard.press('Control+k');
    const field = page.getByTestId('admin-search-field');
    await expect(field).toBeVisible();
    await field.fill('copain');
    await expect(page.getByTestId('search-hit-group')).toHaveCount(1);
    await page.getByTestId('search-hit-group').click();

    await expect(page).toHaveURL(/\/admin\/groupes\/\d+$/);
    await expect(page.getByTestId('group-name')).toHaveText('Les copains');

    await page.goBack();
    await expect(page).toHaveURL(origin);
    await expect(page.getByTestId('admin-search')).toHaveCount(0);
  });

  test('une recherche sans résultat le dit', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();

    await page.getByTestId('search-open').click();
    await page.getByTestId('admin-search-field').fill('zzzzzz');

    await expect(page.getByTestId('search-empty')).toBeVisible();
  });
});
