import { test, expect } from '../fixtures/test';
import { AdminPage } from '../pages/admin.page';
import type { ApiTestClient } from '../fixtures/api-client';
import type { Page } from '@playwright/test';

// Le sas « À valider » (onglet Contenu) : plus aucun écran ne l'alimente, la route de test `seed-candidates` y met des identifiants du faux Deezer, qui les lit
// en arrière-plan ; l'admin écoute, coche et ajoute au pool. Rien n'entre dans le pool sans ce clic. Identifiants du faux Deezer : 6 000 001 et suivants (connus, avec extrait, absents du seed),
// 9 000 000 101 (connu, sans extrait, absent du seed), 8 000 000 001 (inconnu de Deezer).

type Seed = { deezerTrackId: number; priority?: 'A' | 'B' | 'C' };

async function openCandidates(page: Page, api: ApiTestClient, seeds: readonly Seed[] = []): Promise<AdminPage> {
  if (seeds.length > 0) await api.seedCandidates(seeds);
  const admin = new AdminPage(page);
  await admin.goto();
  await admin.login();
  // Adresse directe : le premier chargement d'une page paresseuse sur un serveur de développement froid peut recharger la page en route.
  await page.goto('/admin/a-valider');
  await expect(page.getByTestId('candidates-view-todo')).toBeVisible({ timeout: 30_000 });
  return admin;
}

const rows = (page: Page) => page.getByTestId('candidate');
const rowOf = (page: Page, text: string) => rows(page).filter({ hasText: text });

test.describe('Admin - sas À valider', () => {
  test.beforeEach(async ({ api }) => {
    await api.reseed();
  });

  test('lit chez Deezer les morceaux du sas avec leur priorité, sans rien ajouter au pool', async ({ page, api }) => {
    await openCandidates(page, api, [{ deezerTrackId: 6000001, priority: 'A' }, { deezerTrackId: 6000002, priority: 'B' }, { deezerTrackId: 6000003 }]);
    const before = ((await (await page.request.get('/api/admin/catalogue/tracks')).json()) as unknown[]).length;

    await expect(rows(page)).toHaveCount(3);
    await expect(rowOf(page, 'E2E Track 6000001')).toBeVisible();
    // A d'abord, B ensuite, sans priorité à la fin.
    await expect(rows(page).first()).toContainText('E2E Track 6000001');
    await expect(rows(page).last()).toContainText('E2E Track 6000003');
    await expect(rowOf(page, 'E2E Track 6000001').getByTestId('candidate-priority')).toHaveText('A');
    const after = ((await (await page.request.get('/api/admin/catalogue/tracks')).json()) as unknown[]).length;
    expect(after).toBe(before);
  });

  test('dit ce qui ne se peut pas : pas d\'extrait, inconnu de Deezer', async ({ page, api }) => {
    await openCandidates(page, api, [{ deezerTrackId: 9000000101 }, { deezerTrackId: 8000000001 }, { deezerTrackId: 6000001 }]);
    await expect(rows(page)).toHaveCount(3);
    await expect(rowOf(page, '9000000101')).toContainText('Pas d\'extrait');
    await expect(rowOf(page, '8000000001')).toContainText('Introuvable');
    await expect(rowOf(page, '9000000101').getByTestId('candidate-check')).toBeDisabled();
  });

  test('écoute un candidat, puis ajoute la sélection au pool : le morceau quitte le sas', async ({ page, api }) => {
    await openCandidates(page, api, [{ deezerTrackId: 6000001, priority: 'A' }, { deezerTrackId: 6000002, priority: 'B' }]);
    await expect(rows(page)).toHaveCount(2);

    // Le ▶ est à gauche de la ligne et ouvre la fenêtre d'écoute.
    await rowOf(page, 'E2E Track 6000001').getByTestId('candidate-listen').click();
    await expect(page.getByRole('dialog')).toContainText('E2E Track 6000001');
    await page.keyboard.press('Escape');

    await rowOf(page, 'E2E Track 6000001').getByTestId('candidate-check').check();
    await page.getByTestId('candidates-add').click();
    await expect(page.getByTestId('candidates-add-result')).toBeVisible();

    await expect(rows(page)).toHaveCount(1);
    await expect(rowOf(page, 'E2E Track 6000002')).toBeVisible();
    await expect.poll(async () => {
      const tracks = (await (await page.request.get('/api/admin/catalogue/tracks')).json()) as { deezerTrackId: number }[];
      return tracks.some(t => t.deezerTrackId === 6000001);
    }).toBe(true);
    // Le morceau ajouté est dans le pool, l'autre pas.
    const tracks = (await (await page.request.get('/api/admin/catalogue/tracks')).json()) as { deezerTrackId: number }[];
    expect(tracks.some(t => t.deezerTrackId === 6000002)).toBe(false);
  });

  test('écarte un candidat, le retrouve dans les écartés, le remet', async ({ page, api }) => {
    await openCandidates(page, api, [{ deezerTrackId: 6000001 }, { deezerTrackId: 6000002 }]);
    await expect(rows(page)).toHaveCount(2);

    await rowOf(page, 'E2E Track 6000002').getByTestId('candidate-check').check();
    await page.getByTestId('candidates-dismiss').click();
    await expect(rows(page)).toHaveCount(1);

    await page.getByTestId('candidates-view-dismissed').click();
    await expect(rows(page)).toHaveCount(1);
    await rowOf(page, 'E2E Track 6000002').getByTestId('candidate-check').check();
    await page.getByTestId('candidates-restore').click();
    await expect(page.getByTestId('candidates-empty')).toBeVisible();

    await page.getByTestId('candidates-view-todo').click();
    await expect(rows(page)).toHaveCount(2);
  });

  test('le rail relie À valider, Morceaux et Thèmes, la page ouverte reste allumée (les Sources allument À valider)', async ({ page, api }) => {
    const admin = await openCandidates(page, api);

    await expect(admin.tab('À valider')).toHaveAttribute('aria-current', 'page');
    await admin.tab('Thèmes').click();
    await expect(page).toHaveURL(/\/admin\/themes/);
    await expect(admin.tab('Thèmes')).toHaveAttribute('aria-current', 'page');
    await admin.tab('Morceaux').click();
    await expect(page).toHaveURL(/\/admin\/catalogue/);
    await expect(admin.tab('Morceaux')).toHaveAttribute('aria-current', 'page');
    await page.goto('/admin/sources');
    await expect(admin.tab('À valider')).toHaveAttribute('aria-current', 'page');
  });

  test('une route du sas refuse un joueur sans le rôle admin', async ({ page }) => {
    const res = await page.request.get('/api/admin/catalogue/candidates');

    expect([401, 403]).toContain(res.status());
  });
});
