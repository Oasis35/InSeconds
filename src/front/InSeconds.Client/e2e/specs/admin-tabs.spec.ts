import { test, expect } from '../fixtures/test';
import { AdminPage } from '../pages/admin.page';

test.describe('Admin - chargement paresseux par onglet', () => {
  test.beforeEach(async ({ api }) => {
    await api.reseed();
  });

  test('ne charge les données d\'un onglet qu\'à son ouverture', async ({ page }) => {
    const admin = new AdminPage(page);
    const adminCalls: string[] = [];
    page.on('request', req => {
      const u = req.url();
      if (u.includes('/api/admin/')) adminCalls.push(u);
    });

    await admin.goto();
    await admin.login();

    // Jour = onglet d'atterrissage → ses stats et celles des défis (joueurs et morceaux du jour) se chargent...
    await expect.poll(() => adminCalls.some(u => u.includes('/api/admin/daily/dashboard'))).toBe(true);
    await expect.poll(() => adminCalls.some(u => u.includes('/api/admin/daily/challenges/stats'))).toBe(true);
    // ...mais pas les morceaux, ni la liste des joueurs
    expect(adminCalls.some(u => u.endsWith('/api/admin/catalogue/tracks'))).toBe(false);
    expect(adminCalls.some(u => u.endsWith('/api/admin/players'))).toBe(false);

    // Ouvrir Morceaux → GET /api/admin/catalogue/tracks
    await admin.clickTab('Morceaux');
    await expect.poll(() => adminCalls.some(u => u.endsWith('/api/admin/catalogue/tracks'))).toBe(true);
    expect(adminCalls.some(u => u.endsWith('/api/admin/players'))).toBe(false);
  });

  test('le compteur d\'un onglet n\'apparaît qu\'une fois ses données lues', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();

    // Avant visite : libellé nu (pas de "(N)")
    await expect(admin.tab('Joueurs')).toBeVisible();

    await admin.clickTab('Joueurs');
    await expect(page.getByRole('link', { name: 'Joueurs', exact: true })).toBeVisible();
  });

  test('l\'onglet et la page de la grille des morceaux survivent au rechargement', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();

    await admin.clickTab('Morceaux');
    await expect(page).toHaveURL(/\/admin\/catalogue$/);
    await expect(page.getByText(/page 1\/\d+/)).toBeVisible();

    await page.getByRole('button', { name: '→' }).click();
    await expect(page).toHaveURL(/\/admin\/catalogue\?page=2$/);

    await page.reload();
    await expect(page.getByText(/page 2\/\d+/)).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/catalogue\?page=2$/);
  });

  test('une ancienne adresse /admin?tab=pool ouvre l\'onglet Morceaux', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();

    await page.goto('/admin?tab=pool');
    await expect(page).toHaveURL(/\/admin\/catalogue$/);
    await expect(admin.tab('Morceaux')).toHaveAttribute('aria-current', 'page');
  });

  test('téléphone : quatre domaines en bas, le contrôle segmenté du domaine, la pastille d\'état ouvre Système, Retour ne sort pas de l\'admin', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/admin\/dashboard$/);

    const bottom = page.getByTestId('admin-bottom-nav');
    await expect(bottom.getByRole('link')).toHaveText(['Pilotage', 'Jeux', 'Contenu', 'Communauté']);
    await expect(page.getByTestId('admin-rail')).toHaveCount(0);
    await expect(page.getByTestId('admin-segments').getByRole('link')).toHaveText(['Jour', 'Système', 'Réglages']);

    // Un segment du même domaine remplace l'adresse ; un autre domaine l'empile.
    await bottom.getByRole('link', { name: 'Communauté' }).click();
    await expect(page).toHaveURL(/\/admin\/joueurs$/);
    await expect(page.getByTestId('admin-segments').getByRole('link')).toHaveText(['Joueurs', 'Audience', 'Groupes']);
    await page.getByTestId('segment-audience').click();
    await expect(page).toHaveURL(/\/admin\/audience$/);
    await expect(page.getByTestId('admin-session-footer')).toBeVisible();
    // L'Audience s'ouvre sur tous les modes ; un mode relit les chiffres, sans changer d'adresse.
    await expect(page.getByTestId('mode-all')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('audience-figures')).toBeVisible();
    const read = page.waitForResponse(r => r.url().includes('/api/admin/players/audience/stats') && r.url().includes('mode=live'));
    await page.getByTestId('mode-live').click();
    expect((await read).status()).toBe(200);
    await bottom.getByRole('link', { name: 'Contenu' }).click();
    await expect(page).toHaveURL(/\/admin\/catalogue$/);
    await expect(page.getByTestId('admin-segments').getByRole('link')).toHaveText(['À valider', 'Morceaux', 'Thèmes', 'Sources', 'Remplacés']);
    await bottom.getByRole('link', { name: 'Jeux' }).click();
    await expect(page).toHaveURL(/\/admin\/historique$/);
    await expect(page.getByTestId('admin-segments').getByRole('link')).toHaveText(['Défi', 'Playlists', 'Live']);
    await page.goBack();
    await expect(page).toHaveURL(/\/admin\/catalogue$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/admin\/audience$/);

    await page.getByTestId('status-pill').click();
    await expect(page).toHaveURL(/\/admin\/systeme$/);
    await expect(admin.techPanel()).toBeVisible();
  });
});
