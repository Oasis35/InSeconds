import { test, expect } from '../fixtures/test';
import { AdminPage } from '../pages/admin.page';

// L'onglet « Groupes » de l'admin : la modération des groupes (renommer, remettre un nom à zéro, supprimer). Le groupe est créé par
// l'API des joueurs, avec le compte admin des tests (un compte comme un autre).

test.describe('Admin - groupes', () => {
  test.beforeEach(async ({ api }) => {
    await api.reset();
  });

  test('un groupe se renomme, se remet à zéro puis se supprime', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    const created = await page.request.post('/api/social/groups', { data: { name: 'Les copains' } });
    expect(created.ok(), 'création du groupe').toBe(true);

    await admin.clickTab('Groupes');
    await expect(page).toHaveURL(/\/admin\/groupes/);
    const row = page.getByTestId('admin-group');
    await expect(row).toHaveCount(1);
    await expect(row.getByTestId('admin-group-name')).toHaveText('Les copains');

    // La modération et les membres ne se montrent qu'en dépliant le groupe.
    const sheet = page.getByTestId('admin-detail');
    await expect(sheet).toHaveCount(0);
    await row.getByTestId('open-group').click();
    await expect(page).toHaveURL(/groupe=/);
    await expect(sheet.getByTestId('group-member')).toHaveCount(1);

    // Renommer sur place.
    await sheet.getByTestId('rename-group').click();
    await sheet.locator('input').fill('Les amis');
    await sheet.locator('input').press('Enter');
    await expect(row.getByTestId('admin-group-name')).toHaveText('Les amis');

    // Remettre le nom à zéro : un nom neutre, après confirmation.
    await sheet.getByTestId('reset-group-name').click();
    await sheet.getByTestId('confirm-reset').click();
    await expect(row.getByTestId('admin-group-name')).toHaveText(/^Groupe \d+$/);

    // Supprimer, après confirmation : la liste est vide.
    await sheet.getByTestId('delete-group').click();
    await sheet.getByTestId('confirm-delete').click();
    await expect(page.getByTestId('admin-group')).toHaveCount(0);
    await expect(sheet).toHaveCount(0);
  });

  test('la feuille est à droite de la liste sur PC, plein écran sur téléphone, sans rien couper', async ({ page }) => {
    await page.addInitScript(() => { (window as { __envBanner?: boolean }).__envBanner = true; });
    // Deux membres aux pseudos longs : la ligne qui débordait est celle des boutons d'un membre qui n'est pas le créateur.
    await page.route('**/api/admin/social/groups/*/members', route => route.fulfill({
      json: {
        members: [
          { pseudo: 'joueur-6fbae3c71861-tres-long', isOwner: true, joinedAt: '2026-11-29T10:00:00Z' },
          { pseudo: 'joueur-32187edaea3c-tres-long', isOwner: false, joinedAt: '2026-11-29T10:00:00Z' },
        ],
      },
    }));
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    expect((await page.request.post('/api/social/groups', { data: { name: 'Les copains' } })).ok(), 'création du groupe').toBe(true);
    await admin.clickTab('Groupes');
    await page.getByTestId('open-group').click();

    const sheet = page.getByTestId('admin-detail');
    // La feuille et son corps (qui défile en plein écran) : aucun contenu plus large qu'eux.
    const overflow = () => sheet.evaluate(element => [element, ...element.children].filter(e => e.scrollWidth > e.clientWidth + 1).length);
    const insideSheet = async (testId: string) => {
      const [outer, inner] = [(await sheet.boundingBox())!, (await sheet.getByTestId(testId).last().boundingBox())!];
      expect(inner.x + inner.width, `${testId} dans la feuille`).toBeLessThanOrEqual(outer.x + outer.width);
    };

    await expect(sheet.getByTestId('group-member')).toHaveCount(2);
    const list = (await page.getByTestId('admin-groups-page').boundingBox())!;
    const column = (await sheet.boundingBox())!;
    expect(column.x, 'à droite de la liste').toBeGreaterThanOrEqual(list.x + list.width);
    expect(column.y, 'sous le bandeau DEV').toBeGreaterThanOrEqual(32);
    expect(await overflow()).toBe(0);
    await insideSheet('member-make-owner');
    await insideSheet('member-remove');

    await page.setViewportSize({ width: 360, height: 740 });
    await expect(sheet).toHaveAttribute('role', 'dialog');
    expect((await sheet.boundingBox())!.y, 'sous le bandeau DEV').toBe(32);
    expect(await overflow()).toBe(0);
    await insideSheet('member-make-owner');
    await insideSheet('member-remove');
    const [name, button] = [(await sheet.getByTestId('member-open').last().boundingBox())!, (await sheet.getByTestId('member-remove').last().boundingBox())!];
    expect(button.y, 'les boutons sous le pseudo').toBeGreaterThanOrEqual(name.y + name.height);
    expect(button.height, 'cible tactile').toBeGreaterThanOrEqual(44);
    await sheet.getByTestId('member-remove').last().click();
    expect((await sheet.getByTestId('confirm-remove-member').boundingBox())!.height, 'cible tactile de la confirmation').toBeGreaterThanOrEqual(44);
  });
});
