import { test, expect } from '../fixtures/test';
import { loginAsPlayer } from '../fixtures/player-login';
import { AdminPage } from '../pages/admin.page';

// L'écran « Playlists » de l'admin : un testeur crée un défi sur la playlist du faux Deezer, puis l'admin la retrouve (titre, déposant, compteurs), ouvre sa fiche,
// lit son historique (deux lignes fictives, semées par `/api/e2e/seed-playlist-journal`) et tente une vérification (refusée : la playlist vient d'être lue).

const PLAYLIST_LINK = 'https://www.deezer.com/fr/playlist/424242';
const PLAYLIST_ID = 424242;

test.describe('Admin - playlists', () => {
  test.beforeEach(async ({ api }) => {
    await api.reset();
  });

  test('la liste, la fiche, l\'historique d\'une playlist et le bouton Actualiser', async ({ page, api }) => {
    const playerId = await loginAsPlayer(page, 'deposant@e2e.test', 'DeposantE2E');
    await api.grantPermission(playerId, 'players.tester');
    await page.goto('/playlists/new');
    await page.getByTestId('new-challenge-input').fill(PLAYLIST_LINK);
    await page.getByTestId('new-challenge-submit').click();
    await expect(page.getByTestId('challenge-ready')).toBeVisible();
    await api.seedPlaylistJournal(PLAYLIST_ID);

    const admin = new AdminPage(page);
    await admin.login();
    await admin.clickTab('Playlists');
    await expect(page).toHaveURL(/\/admin\/playlists/);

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
  });
});
