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
/** Les cases à cocher n'apparaissent qu'en mode sélection. */
const selectMode = (page: Page) => page.getByTestId('candidates-select-toggle').click();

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
    const after = ((await (await page.request.get('/api/admin/catalogue/tracks')).json()) as unknown[]).length;
    expect(after).toBe(before);
  });

  test('montre les indicateurs par source : le rang et les fans de l\'artiste sur la pastille Deezer, rien de l\'origine hors contributeur', async ({ page, api }) => {
    // Les fans arrivent après la lecture du morceau (une pause d'un lot, puis la relecture de la liste) : plus que les 30 s d'un test ordinaire.
    test.slow();
    await openCandidates(page, api, [{ deezerTrackId: 6000001 }]);
    const row = rowOf(page, 'E2E Track 6000001');

    await expect(row.getByTestId('candidate-source')).toHaveCount(0);
    // Les chiffres Deezer (rang, fans) sont sur la ligne repliée ; rien de « nos joueurs » : c'est dans le détail.
    await expect(row.getByTestId('candidate-data-deezer')).toBeVisible({ timeout: 30_000 });
    await expect(row.getByTestId('candidate-rank')).toBeVisible();
    await expect(row.getByTestId('candidate-fans')).toBeVisible();
    // Aucun joueur n'a répondu sur les morceaux de cet artiste au pool : ni taux, ni vote.
    await expect(row.getByTestId('candidate-found')).toHaveCount(0);
    await expect(row.getByTestId('candidate-vote-short')).toHaveCount(0);

    // Le détail se déplie au toucher du titre : les chiffres de la ligne laissent la place à la tuile du détail.
    await expect(row.getByTestId('candidate-details')).toHaveCount(0);
    await row.getByTestId('candidate-title-toggle').click();
    await expect(row.getByTestId('candidate-data-deezer')).toHaveCount(0);
    await expect(row.getByTestId('candidate-rank')).toBeVisible();
  });

  test('trie la liste par un indicateur depuis « Filtres », le tri compte dans le chiffre des filtres', async ({ page, api }) => {
    await openCandidates(page, api, [{ deezerTrackId: 6000001, priority: 'A' }, { deezerTrackId: 6000002 }, { deezerTrackId: 6000003, priority: 'B' }]);
    await expect(rows(page)).toHaveCount(3);
    // Par défaut : A, B, puis sans priorité.
    await expect(rows(page).first()).toContainText('E2E Track 6000001');
    await expect(rows(page).last()).toContainText('E2E Track 6000002');

    await page.getByTestId('candidates-filters-toggle').click();
    await page.getByTestId('candidates-sort-rank').click();

    // Le rang du faux Deezer grandit avec l'identifiant : le plus connu d'abord.
    await expect(rows(page).first()).toContainText('E2E Track 6000003');
    await expect(rows(page).last()).toContainText('E2E Track 6000001');
    await expect(page.getByTestId('candidates-filters-count')).toHaveText('1');

    await page.getByTestId('candidates-sort-default').click();
    await expect(rows(page).first()).toContainText('E2E Track 6000001');
  });

  test('téléphone : la ligne tient à 320 px, sans défilement horizontal, avec le vote dans la ligne dépliée', async ({ page, api }) => {
    test.slow();
    await api.seedCandidates([{ deezerTrackId: 6000001 }]);
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto('/admin/a-valider');
    await expect(page.getByTestId('candidates-view-todo')).toBeVisible({ timeout: 30_000 });
    const row = rowOf(page, 'E2E Track 6000001');
    await expect(row.getByTestId('candidate-data-deezer')).toBeVisible({ timeout: 30_000 });
    await expect(row.getByTestId('candidate-fans')).toBeVisible();
    // Écarter et Ajouter sont sur la ligne ; « Au vote » s'ouvre avec le détail.
    await expect(row.getByTestId('candidate-dismiss')).toBeVisible();
    await expect(row.getByTestId('candidate-vote')).toBeHidden();
    await row.getByTestId('candidate-title-toggle').click();
    await expect(row.getByTestId('candidate-detail-vote')).toBeVisible();

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('dit ce qui ne se peut pas : pas d\'extrait, inconnu de Deezer', async ({ page, api }) => {
    await openCandidates(page, api, [{ deezerTrackId: 9000000101 }, { deezerTrackId: 8000000001 }, { deezerTrackId: 6000001 }]);
    await expect(rows(page)).toHaveCount(3);
    await expect(rowOf(page, '9000000101')).toContainText('Pas d\'extrait');
    await expect(rowOf(page, '8000000001')).toContainText('Introuvable');
    await selectMode(page);
    await expect(rowOf(page, '9000000101').getByTestId('candidate-check')).toBeDisabled();
  });

  test('écoute un candidat dans sa ligne, sans fenêtre, puis l\'ajoute au pool sur place : il quitte le sas', async ({ page, api }) => {
    await openCandidates(page, api, [{ deezerTrackId: 6000001, priority: 'A' }, { deezerTrackId: 6000002, priority: 'B' }]);
    await expect(rows(page)).toHaveCount(2);
    // Le « ? » dit ce que sont les chiffres et l'ordre de la liste.
    await page.getByTestId('help-toggle').click();
    await expect(page.getByTestId('help-bubble')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('help-bubble')).toHaveCount(0);

    // Le ▶ est à gauche de la ligne : elle est marquée (le son), sans fenêtre ni barre de lecture.
    await rowOf(page, 'E2E Track 6000001').getByTestId('candidate-listen').click();
    await expect(rowOf(page, 'E2E Track 6000001')).toHaveAttribute('data-active', 'true');
    await expect(page.getByTestId('candidate-progress')).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // Un seul lecteur : écouter l'autre ligne démarque la première.
    await rowOf(page, 'E2E Track 6000002').getByTestId('candidate-listen').click();
    await expect(page.locator('[data-testid="candidate"][data-active="true"]')).toHaveCount(1);
    await expect(rowOf(page, 'E2E Track 6000001')).not.toHaveAttribute('data-active', 'true');

    // Ajouter est sur la ligne fermée : pas besoin d'écouter d'abord.
    await expect(rowOf(page, 'E2E Track 6000001').getByTestId('candidate-add')).toBeVisible();
    await expect(rowOf(page, 'E2E Track 6000001').getByTestId('candidate-dismiss')).toBeVisible();
    await rowOf(page, 'E2E Track 6000001').getByTestId('candidate-add').click();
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

  test('coche des candidats : la barre d\'action contextuelle ajoute la sélection au pool', async ({ page, api }) => {
    await openCandidates(page, api, [{ deezerTrackId: 6000001 }, { deezerTrackId: 6000002 }, { deezerTrackId: 6000003 }]);
    await expect(rows(page)).toHaveCount(3);
    await expect(page.getByTestId('admin-action-bar')).toHaveCount(0);

    await selectMode(page);
    await rowOf(page, 'E2E Track 6000001').getByTestId('candidate-check').check();
    await rowOf(page, 'E2E Track 6000002').getByTestId('candidate-check').check();
    await expect(page.getByTestId('admin-action-bar-count')).toContainText('2');
    await page.getByTestId('admin-action-add').click();
    await expect(page.getByTestId('candidates-add-result')).toBeVisible();

    await expect(rows(page)).toHaveCount(1);
    await expect(page.getByTestId('admin-action-bar')).toHaveCount(0);
  });

  test('écarte un candidat sur place, le retrouve dans les écartés, le remet', async ({ page, api }) => {
    await openCandidates(page, api, [{ deezerTrackId: 6000001 }, { deezerTrackId: 6000002 }]);
    await expect(rows(page)).toHaveCount(2);

    await rowOf(page, 'E2E Track 6000002').getByTestId('candidate-dismiss').click();
    await expect(rows(page)).toHaveCount(1);

    await page.getByTestId('candidates-view-dismissed').click();
    await expect(rows(page)).toHaveCount(1);
    // Remis par la barre contextuelle (case cochée), puis la liste à traiter a de nouveau les deux.
    await selectMode(page);
    await rowOf(page, 'E2E Track 6000002').getByTestId('candidate-check').check();
    await page.getByTestId('admin-action-restore').click();
    await expect(page.getByTestId('candidates-empty')).toBeVisible();

    await page.getByTestId('candidates-view-todo').click();
    await expect(rows(page)).toHaveCount(2);
  });

  test('le segment « À valider » compte les candidats dès l\'ouverture du domaine, sans ouvrir le sas', async ({ page, api }) => {
    await api.seedCandidates([{ deezerTrackId: 6000001 }, { deezerTrackId: 6000002 }]);
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();

    await page.goto('/admin/catalogue');
    await expect(admin.tab('À valider')).toContainText('2');
  });

  test('téléphone : cocher un candidat remplace le contrôle segmenté par la barre d\'action', async ({ page, api }) => {
    await api.seedCandidates([{ deezerTrackId: 6000001 }]);
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/admin/a-valider');
    await expect(page.getByTestId('candidates-view-todo')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('admin-segments')).toBeVisible();

    await selectMode(page);
    await rowOf(page, 'E2E Track 6000001').getByTestId('candidate-check').check();

    await expect(page.getByTestId('admin-action-bar')).toBeVisible();
    await expect(page.getByTestId('admin-segments')).toHaveCount(0);
    await page.getByTestId('admin-action-bar-clear').click();
    await expect(page.getByTestId('admin-segments')).toBeVisible();
  });

  test('le rail relie À valider, Morceaux et Thèmes, la page ouverte reste allumée', async ({ page, api }) => {
    const admin = await openCandidates(page, api);

    await expect(admin.tab('À valider')).toHaveAttribute('aria-current', 'page');
    await admin.tab('Thèmes').click();
    await expect(page).toHaveURL(/\/admin\/themes/);
    await expect(admin.tab('Thèmes')).toHaveAttribute('aria-current', 'page');
    await admin.tab('Morceaux').click();
    await expect(page).toHaveURL(/\/admin\/catalogue/);
    await expect(admin.tab('Morceaux')).toHaveAttribute('aria-current', 'page');
  });

  test('Sources est un onglet de Contenu : il s\'ouvre depuis chaque page de Contenu et s\'allume comme les autres', async ({ page, api }) => {
    const admin = await openCandidates(page, api);

    for (const [name, path] of [['À valider', 'a-valider'], ['Morceaux', 'catalogue'], ['Thèmes', 'themes']] as const) {
      await admin.tab(name).click();
      await expect(page).toHaveURL(new RegExp(`/admin/${path}`));

      await admin.tab('Sources').click();
      await expect(page).toHaveURL(/\/admin\/sources$/);
      await expect(page.getByTestId('sources-pool')).toBeVisible();
      await expect(admin.tab('Sources')).toHaveAttribute('aria-current', 'page');
      await expect(admin.tab(name)).not.toHaveAttribute('aria-current', 'page');
    }
  });

  test('Sources est un tableau : le fil en tête, puis Deezer (son logo) dont le détail porte « Relire les fans »', async ({ page, api }) => {
    const admin = await openCandidates(page, api);

    await admin.tab('Sources').click();
    await expect(page).toHaveURL(/\/admin\/sources$/);

    await expect(page.getByTestId('flow-validate')).toBeVisible();
    await expect(page.getByTestId('sources-group-deezer-title').getByRole('img', { name: 'Deezer' })).toBeVisible();
    // Le détail est replié à l'arrivée : un toucher sur « Détail » montre les playlists suivies et les fans.
    await page.getByTestId('sources-deezer-toggle').click();
    await expect(page.getByTestId('sources-group-deezer').getByTestId('sources-fans')).toBeVisible();
    await expect(page.getByTestId('sources-group-deezer').getByTestId('playlist-input')).toBeVisible();
    // Aucun candidat sans fans (le faux Deezer les donne tous) : rien à relire.
    await expect(page.getByTestId('fans-reread')).toBeDisabled();
  });

  test('l\'ancien lien « Sources » d\'À valider n\'existe plus', async ({ page, api }) => {
    await openCandidates(page, api);

    await expect(page.getByTestId('candidates-sources-link')).toHaveCount(0);
  });

  test('une route du sas refuse un joueur sans le rôle admin', async ({ page }) => {
    const res = await page.request.get('/api/admin/catalogue/candidates');

    expect([401, 403]).toContain(res.status());
  });
});
