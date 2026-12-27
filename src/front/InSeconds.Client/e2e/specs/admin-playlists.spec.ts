import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import type { ApiTestClient } from '../fixtures/api-client';
import { test, expect } from '../fixtures/test';
import { loginAsPlayer } from '../fixtures/player-login';
import { AdminPage } from '../pages/admin.page';

// L'écran « Playlists » de l'admin : un testeur crée un défi sur la playlist du faux Deezer, puis l'admin la retrouve (titre, déposant, compteurs), ouvre sa fiche,
// lit son historique (deux lignes fictives, semées par `/api/e2e/seed-playlist-journal`) et tente une vérification (refusée : la playlist vient d'être lue).
// Les titres muets (le faux Deezer n'en a pas : la réponse de la fiche est complétée par le test) se paginent et s'exportent sur ordinateur, et ont leur écran sur
// téléphone ; la recherche de leurs versions jouables avance sous les yeux de l'admin, sans un clic.

const PLAYLIST_LINK = 'https://www.deezer.com/fr/playlist/424242';
const PLAYLIST_ID = 424242;

test.describe('Admin - playlists', () => {
  test.beforeEach(async ({ api }) => {
    await api.reset();
  });

  async function createPlaylist(page: Page, api: ApiTestClient): Promise<void> {
    const playerId = await loginAsPlayer(page, 'deposant@e2e.test', 'DeposantE2E');
    await api.grantPermission(playerId, 'players.tester');
    await page.goto('/playlists/new');
    await page.getByTestId('new-challenge-input').fill(PLAYLIST_LINK);
    await page.getByTestId('new-challenge-submit').click();
    await expect(page.getByTestId('challenge-ready')).toBeVisible();
  }

  test('la liste, la fiche, l\'historique d\'une playlist et le bouton Actualiser', async ({ page, api }) => {
    await createPlaylist(page, api);
    await api.seedPlaylistJournal(PLAYLIST_ID);

    const admin = new AdminPage(page);
    await admin.login();
    await admin.clickTab('Playlists');
    await expect(page).toHaveURL(/\/admin\/playlists/);

    // La fréquentation du jour, en tête : le défi vient d'être créé, personne ne l'a joué.
    await expect(page.getByTestId('today-extra').locator('p').first()).toHaveText('1');
    await expect(page.getByTestId('today-games').locator('p').first()).toHaveText('0');

    // La liste : la playlist, son déposant.
    const row = page.getByTestId('admin-playlist');
    await expect(row).toHaveCount(1);
    await expect(row.getByTestId('admin-playlist-title')).toHaveText('Road trip E2E');
    await expect(row.getByTestId('admin-playlist-owner')).toHaveText('DeposantE2E');

    // La fiche s'ouvre dans l'adresse, avec ses compteurs.
    await row.getByTestId('open-playlist').click();
    await expect(page).toHaveURL(/playlist=/);
    await expect(page.getByTestId('detail-counters')).toBeVisible();
    // Fiche ouverte sur un écran de 1200 px : la liste s'empile, le nom reste lisible (il avait une largeur nulle en colonnes).
    await page.setViewportSize({ width: 1200, height: 800 });
    await expect(row.getByTestId('admin-playlist-title')).toBeVisible();
    // Deux colonnes : la fiche à droite de la liste, les muets ouverts d'office (le faux Deezer n'en a aucun).
    const listBox = (await page.getByTestId('admin-playlists-page').boundingBox())!;
    const detailBox = (await page.getByTestId('admin-detail').boundingBox())!;
    expect(detailBox.x).toBeGreaterThanOrEqual(listBox.x + listBox.width);
    await expect(page.getByTestId('detail-tab-silent')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('detail-silent-none')).toBeVisible();
    await page.getByTestId('detail-tab-tracks').click();
    await expect(page.getByTestId('detail-tracks')).toBeVisible();

    // L'historique : deux lignes, la plus récente d'abord ; un clic déplie les morceaux dont l'état a changé.
    await page.getByTestId('detail-tab-history').click();
    const runs = page.getByTestId('history-run');
    await expect(runs).toHaveCount(2);
    await runs.first().getByTestId('history-summary').click();
    const changes = page.getByTestId('history-change');
    await expect(changes).toHaveCount(1);
    await expect(changes.first()).toContainText('Titre devenu muet');

    // « Actualiser » : la playlist vient d'être vérifiée à sa création, l'écran dit de réessayer plus tard (le cas « mise en file » est couvert par les tests d'intégration).
    await page.getByTestId('detail-tab-tracks').click();
    await page.getByTestId('detail-refresh').click();
    await expect(page.getByTestId('detail-refresh-error')).toBeVisible();

    // « Masquer le titre » : l'admin garde le vrai titre, barré ; « Rétablir le titre » défait tout (ce que les joueurs lisent : tests d'intégration).
    await page.getByTestId('detail-mask').click();
    await expect(page.getByTestId('detail-masked-title')).toHaveText('Road trip E2E');
    await expect(page.getByRole('heading', { name: 'Playlist Deezer' })).toBeVisible();
    await page.getByTestId('detail-mask').click();
    await expect(page.getByTestId('detail-masked-title')).toHaveCount(0);
  });

  test('les titres muets : paginés et exportés sur ordinateur, un écran à part sur téléphone', async ({ page, api }) => {
    await createPlaylist(page, api);
    await page.route(/\/api\/admin\/playlists\/\d+$/, async route => {
      const response = await route.fetch();
      const silent = Array.from({ length: 23 }, (_, i) => ({ artist: `Artiste ${i + 1}`, title: `=Titre ${i + 1}` }));
      await route.fulfill({ response, json: { ...(await response.json()), silent } });
    });

    const admin = new AdminPage(page);
    await admin.login();
    await admin.clickTab('Playlists');
    await page.getByTestId('open-playlist').click();
    const lines = page.getByTestId('detail-silent').getByRole('listitem');
    await expect(lines).toHaveCount(10);
    await page.getByTestId('muted-next').click();
    await page.getByTestId('muted-next').click();
    await expect(lines).toHaveCount(3);

    // L'export contient tous les muets, pas seulement la page affichée, et neutralise les débuts de formule.
    const downloading = page.waitForEvent('download');
    await page.getByTestId('muted-export').click();
    const download = await downloading;
    expect(download.suggestedFilename()).toMatch(/^inseconds-muets-road-trip-e2e-\d{4}-\d{2}-\d{2}\.csv$/);
    const rows = (await readFile(await download.path(), 'utf8')).split('\r\n').filter(Boolean);
    expect(rows).toHaveLength(24);
    expect(rows[23]).toBe('"Artiste 23";"\'=Titre 23";""');

    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByTestId('detail-row-silent').click();
    await expect(lines).toHaveCount(20);
    await page.getByTestId('muted-more').click();
    await expect(lines).toHaveCount(23);
    // La ligne Retour reste à portée au bout de la liste ; elle revient à la fiche.
    await lines.last().scrollIntoViewIfNeeded();
    await expect(page.getByTestId('detail-back')).toBeInViewport();
    await page.getByTestId('detail-back').click();
    await expect(page.getByTestId('detail-row-silent')).toBeVisible();

    // Le Retour du navigateur aussi revient de la liste à la fiche, puis ferme la fiche.
    await page.getByTestId('detail-row-tracks').click();
    await expect(page).toHaveURL(/playlist=\d+&liste=tracks/);
    await expect(page.getByTestId('detail-tracks')).toBeVisible();
    await page.goBack();
    await expect(page.getByTestId('detail-menu')).toBeVisible();
    await expect(page).toHaveURL(/playlist=\d+$/);
    await page.goBack();
    await expect(page.getByTestId('admin-detail')).toHaveCount(0);
    await expect(page).toHaveURL(/\/admin\/playlists$/);
  });

  test('la synchronisation des muets : la fiche se relit seule jusqu\'à la fin de la recherche', async ({ page, api }) => {
    await createPlaylist(page, api);
    // Le faux Deezer n'a pas de muet : la recherche de la fiche est jouée par le test, une étape à chaque lecture.
    const since = new Date(Date.now() - 40_000).toISOString();
    const steps = [
      { replaced: 1, withoutVersion: 1, left: 4, state: 'running', since },
      { replaced: 3, withoutVersion: 1, left: 2, state: 'running', since },
      { replaced: 4, withoutVersion: 2, left: 0, state: 'done', since },
    ];
    let reads = 0;
    await page.route(/\/api\/admin\/playlists\/\d+$/, async route => {
      const search = steps[Math.min(reads++, steps.length - 1)];
      const response = await route.fetch();
      const body = await response.json();
      const playlist = { ...body.playlist, silent: search.withoutVersion + search.left, searching: search.state === 'running', problem: search.state === 'done' };
      await route.fulfill({ response, json: { ...body, playlist, search } });
    });

    const admin = new AdminPage(page);
    await admin.login();
    await admin.clickTab('Playlists');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByTestId('open-playlist').click();

    await expect(page.getByTestId('sync-state')).toHaveText('En cours');
    await expect(page.getByTestId('sync-counts')).toHaveText('1 remplacés · 1 sans solution · 4 restent');
    await expect(page.getByTestId('sync-note')).toContainText('Lancée il y a');
    // Sans un clic : la fiche avance, puis finit.
    await expect(page.getByTestId('sync-counts')).toHaveText('3 remplacés · 1 sans solution · 2 restent', { timeout: 10_000 });
    await expect(page.getByTestId('sync-state')).toHaveText('Terminée', { timeout: 10_000 });

    // La ligne de la liste a suivi la fiche.
    await page.goBack();
    await expect(page.getByTestId('admin-detail')).toHaveCount(0);
    await expect(page.getByTestId('admin-playlist')).toContainText('2 muets sans solution');
  });
});
