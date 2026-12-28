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

    // Les membres et la modération sont sur la page du groupe.
    await expect(page.getByTestId('group-moderation')).toHaveCount(0);
    await row.getByTestId('open-group').click();
    await expect(page).toHaveURL(/\/admin\/groupes\/\d+$/);
    await expect(page.getByTestId('group-member')).toHaveCount(1);
    const name = page.getByTestId('group-name');
    const moderation = page.getByTestId('group-moderation');

    // Renommer sur place.
    await moderation.getByTestId('rename-group').click();
    await moderation.locator('input').fill('Les amis');
    await moderation.locator('input').press('Enter');
    await expect(name).toHaveText('Les amis');

    // Remettre le nom à zéro : un nom neutre, après confirmation. La liste le montre aussi.
    await moderation.getByTestId('reset-group-name').click();
    await moderation.getByTestId('confirm-reset').click();
    await expect(name).toHaveText(/^Groupe \d+$/);
    await page.getByTestId('back-to-groups').click();
    await expect(row.getByTestId('admin-group-name')).toHaveText(/^Groupe \d+$/);
    await row.getByTestId('open-group').click();

    // Supprimer, après confirmation : la liste, vide, prend la place de la page.
    await moderation.getByTestId('delete-group').click();
    await moderation.getByTestId('confirm-delete').click();
    await expect(page).toHaveURL(/\/admin\/groupes$/);
    await expect(page.getByTestId('admin-group')).toHaveCount(0);
  });

  test('la page d\'un groupe : deux colonnes sur PC, une seule sur téléphone, sans rien couper', async ({ page }) => {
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

    const members = page.getByTestId('group-members');
    const moderation = page.getByTestId('group-moderation');
    const inside = async (testId: string) => {
      const [outer, inner] = [(await members.boundingBox())!, (await members.getByTestId(testId).last().boundingBox())!];
      expect(inner.x + inner.width, `${testId} dans la carte`).toBeLessThanOrEqual(outer.x + outer.width);
    };

    await expect(members.getByTestId('group-member')).toHaveCount(2);
    const [left, right] = [(await members.boundingBox())!, (await moderation.boundingBox())!];
    expect(right.x, 'la modération à droite des membres').toBeGreaterThanOrEqual(left.x + left.width);
    await inside('member-make-owner');
    await inside('member-remove');

    await page.setViewportSize({ width: 360, height: 740 });
    await expect.poll(async () => { const m = (await moderation.boundingBox())!; return (await members.boundingBox())!.y - m.y - m.height; }, 'la modération au-dessus des membres').toBeGreaterThan(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await inside('member-make-owner');
    await inside('member-remove');
    const [name, button] = [(await members.getByTestId('member-open').last().boundingBox())!, (await members.getByTestId('member-remove').last().boundingBox())!];
    expect(button.y, 'les boutons sous le pseudo').toBeGreaterThanOrEqual(name.y + name.height);
    expect(button.height, 'cible tactile').toBeGreaterThanOrEqual(44);
    await members.getByTestId('member-remove').last().click();
    expect((await members.getByTestId('confirm-remove-member').boundingBox())!.height, 'cible tactile de la confirmation').toBeGreaterThanOrEqual(44);
  });
});
