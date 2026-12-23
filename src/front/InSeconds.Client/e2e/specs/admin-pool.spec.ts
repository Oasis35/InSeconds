import { test, expect } from '../fixtures/test';
import { AdminPage } from '../pages/admin.page';

test.describe('Admin - pool', () => {
  test.beforeEach(async ({ api }) => {
    await api.reseed();
  });

  test('affiche le tableau avec tous les morceaux', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await new AdminPage(page).clickTab('Morceaux');
    // En-têtes du tableau
    await expect(page.getByRole('columnheader', { name: 'Artiste', exact: true })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Titre', exact: true })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Extrait' })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Statut' })).toBeVisible();
    // Le pool seul : ni onglets de vue, ni colonne « Joué par », ni colonne propre à un mode.
    await expect(page.getByRole('tablist', { name: 'Vue du pool' })).toHaveCount(0);
    await expect(page.getByRole('columnheader', { name: 'Joué par' })).toHaveCount(0);
    await expect(page.getByRole('columnheader', { name: /Dernière utilisation/ })).toHaveCount(0);
  });

  test('filtre par texte sur artiste', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await new AdminPage(page).clickTab('Morceaux');
    await admin.poolSearchInput().fill('Eminem');
    await expect(page.getByRole('cell', { name: 'Eminem', exact: true })).toBeVisible();
    // Les autres artistes ne doivent pas apparaître
    await expect(page.getByRole('cell', { name: 'Coldplay', exact: true })).not.toBeVisible();
  });

  test('filtre preview "Manquante" affiche les 5 morceaux sans preview', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await new AdminPage(page).clickTab('Morceaux');
    await admin.poolFilterPreview().selectOption('missing');
    // 5 morceaux sans preview dans le seed
    await expect(page.getByRole('cell', { name: 'Manquante' })).toHaveCount(5);
  });

  test('pool général : colonne Genre (celui de l\'album) et filtre par genre', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await new AdminPage(page).clickTab('Morceaux');
    await expect(page.getByRole('columnheader', { name: 'Genre' })).toBeVisible();

    // Le seed range les morceaux sous les albums du faux Deezer : Pop, Rap/Hip Hop et Dance, Rock, ou aucun genre.
    await admin.poolFilterGenre().selectOption({ label: 'Rock' });

    await expect(page.getByTestId('genres').first()).toHaveText('Rock');
    const genres = await page.getByTestId('genres').allTextContents();
    expect(genres.length).toBeGreaterThan(0);
    expect(genres.every(genre => genre.includes('Rock'))).toBe(true);
  });

  test('filtre par statut : « Disponible » écarte les morceaux utilisés', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await new AdminPage(page).clickTab('Morceaux');

    // Coldplay est dans un défi du seed, Michael Jackson n'a jamais été joué.
    await admin.poolFilterStatus().selectOption('available');
    await admin.poolSearchInput().fill('Coldplay');
    await expect(admin.poolRow('Coldplay')).not.toBeVisible();
    await admin.poolSearchInput().fill('Michael Jackson');
    await expect(admin.poolRow('Michael Jackson')).toBeVisible();
  });

  test('ajoute un morceau via le panneau de recherche', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await new AdminPage(page).clickTab('Morceaux');
    await admin.addButton().click();

    // Cherche dans le panneau (placeholder distinct du filtre pool)
    await admin.addPanelSearchInput().fill('E2E Track');
    // FakeDeezerHandler retourne "E2E Track" - attendre le résultat (debounce 300ms + réseau)
    const result = page.getByText('E2E Artist - E2E Track');
    await expect(result).toBeVisible({ timeout: 10000 });
    await admin.addPanelAddButton().click();
    // « Ajouter » ouvre la feuille de choix : le pool (l'autre choix envoie au vote, voir admin-contributors).
    await page.getByTestId('result-action-pool').click();

    // Le tableau du pool est rechargé, le panneau reste ouvert
    await expect(page.getByRole('cell', { name: 'E2E Artist', exact: true })).toBeVisible();
    await expect(admin.addPanelSearchInput()).toBeVisible();
  });

  test('supprime un morceau individuel avec confirmation', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await new AdminPage(page).clickTab('Morceaux');

    // Filtre sur un morceau disponible connu
    await admin.poolSearchInput().fill('Sabrina Carpenter');
    await expect(page.getByRole('cell', { name: 'Sabrina Carpenter', exact: true })).toBeVisible();

    // La corbeille est sur la ligne
    await admin.poolItem('Sabrina Carpenter').getByTestId('delete-track').click();
    await expect(admin.deleteModal()).toBeVisible();
    await expect(page.getByText('Sabrina Carpenter - Espresso')).toBeVisible();

    await admin.confirmDeleteButton().click();
    await expect(admin.deleteModal()).not.toBeVisible();

    // Le morceau a disparu
    await expect(page.getByRole('cell', { name: 'Sabrina Carpenter', exact: true })).not.toBeVisible();
  });

  test('annule une suppression', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await new AdminPage(page).clickTab('Morceaux');

    await admin.poolSearchInput().fill('Sabrina Carpenter');
    await admin.poolItem('Sabrina Carpenter').getByTestId('delete-track').click();
    await expect(admin.deleteModal()).toBeVisible();

    await admin.cancelDeleteButton().click();
    await expect(admin.deleteModal()).not.toBeVisible();
    // Le morceau est toujours là
    await expect(page.getByRole('cell', { name: 'Sabrina Carpenter', exact: true })).toBeVisible();
  });

  test('un morceau déjà utilisé reste sélectionnable mais ne peut pas être supprimé', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await new AdminPage(page).clickTab('Morceaux');

    // Coldplay - Yellow fait partie du défi J-2 du seed : pas de corbeille, un bouton « Désactiver » à la place.
    await admin.poolSearchInput().fill('Coldplay');
    const row = admin.poolRow('Coldplay');
    await expect(row.getByTestId('delete-track')).toHaveCount(0);
    await expect(row.getByTestId('toggle-disabled-track')).toBeEnabled();
    await expect(row.getByTestId('listen-track')).toBeEnabled();

    await row.getByRole('checkbox').check();
    await page.getByTestId('actions-menu').click();
    await expect(page.getByTestId('delete-selection')).toBeDisabled();
    await expect(page.getByTestId('delete-hint')).toBeVisible();
  });

  test('désactive puis réactive un morceau utilisé, bloque ceux du défi du jour', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await new AdminPage(page).clickTab('Morceaux');

    // Eminem est dans le défi du jour : « Désactiver » grisé.
    await admin.poolSearchInput().fill('Eminem');
    const eminemToggle = admin.poolRow('Eminem').getByTestId('toggle-disabled-track');
    await expect(eminemToggle).toBeDisabled();
    // La raison est dans l'infobulle de la ligne (le bouton grisé n'en affiche pas lui-même).
    await expect(eminemToggle.locator('xpath=..')).toHaveAttribute('title', /désactivable à partir de demain/);

    // Coldplay (défi J-2) : désactivable, reste dans le pool avec le badge « Désactivé ».
    await admin.poolSearchInput().fill('Coldplay');
    await admin.poolRow('Coldplay').getByTestId('toggle-disabled-track').click();
    await expect(admin.poolRow('Coldplay').getByTestId('toggle-disabled-track')).toHaveAccessibleName('Réactiver');
    await expect(admin.poolRow('Coldplay').getByText('Désactivé', { exact: true })).toBeVisible();

    // Retrouvable par le compteur « désactivés », qui ne montre que lui ; « tous » rend la liste.
    await admin.poolSearchInput().fill('');
    await page.getByTestId('count-filter-disabled').click();
    await expect(page.getByTestId('count-filter-disabled')).toHaveAttribute('aria-pressed', 'true');
    await expect(admin.poolRow('Coldplay')).toBeVisible();

    await admin.poolRow('Coldplay').getByTestId('toggle-disabled-track').click();
    await expect(admin.poolRow('Coldplay')).not.toBeVisible();
    await page.getByTestId('count-filter-all').click();
    await admin.poolSearchInput().fill('Coldplay');
    await expect(admin.poolRow('Coldplay').getByTestId('toggle-disabled-track')).toHaveAccessibleName('Désactiver');
  });

  test('renomme un morceau déjà utilisé, défi du jour compris', async ({ page, api }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await new AdminPage(page).clickTab('Morceaux');

    // Eminem est dans le défi du jour : renommable lui aussi, avec un avertissement.
    await admin.poolSearchInput().fill('Eminem');
    await admin.poolItem('Eminem').getByTestId('edit-track').click();
    await expect(page.getByRole('alert').filter({ hasText: 'défi du jour' })).toBeVisible();
    await admin.editTitleInput().fill('Titre corrigé');
    await admin.editSaveButton().click();
    await expect(admin.editModalTitle()).not.toBeVisible();
    await expect(page.getByRole('cell', { name: 'Titre corrigé', exact: true })).toBeVisible();

    // Coldplay (défi J-2) : renommable. Échap referme la modale sans rien changer.
    await admin.poolSearchInput().fill('Coldplay');
    await admin.poolItem('Coldplay').getByTestId('edit-track').click();
    await expect(admin.editModalTitle()).toBeVisible();
    await expect(page.getByRole('alert').filter({ hasText: 'défi du jour' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(admin.editModalTitle()).not.toBeVisible();

    await admin.poolItem('Coldplay').getByTestId('edit-track').click();
    await admin.editTitleInput().fill('Yellow (Live)');
    await admin.editSaveButton().click();
    await expect(admin.editModalTitle()).not.toBeVisible();
    await expect(page.getByRole('cell', { name: 'Yellow (Live)', exact: true })).toBeVisible();

    // Remet le seed d'origine pour les specs suivants.
    await api.reseed();
  });

  test('la fenêtre de modification défile quand elle dépasse l\'écran', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await new AdminPage(page).clickTab('Morceaux');
    await admin.poolSearchInput().fill('Coldplay');
    // Petit écran seulement une fois connecté : en mobile, « Se déconnecter » est replié dans le panneau technique.
    await page.setViewportSize({ width: 375, height: 420 });
    await admin.poolItem('Coldplay').getByTestId('edit-track').click();
    await expect(admin.editModalTitle()).toBeVisible();

    // Le conteneur de la fenêtre défile : sa hauteur visible tient dans l'écran, son contenu est plus haut.
    const container = page.locator('.app-modal-panel > .cdk-dialog-container');
    const box = await container.boundingBox();
    expect(box!.height).toBeLessThanOrEqual(420);
    expect(await container.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);

    // Les boutons du bas restent atteignables par le défilement.
    const cancel = page.getByRole('button', { name: 'Annuler' });
    await cancel.scrollIntoViewIfNeeded();
    await cancel.click();
    await expect(admin.editModalTitle()).not.toBeVisible();
  });

  test('sur téléphone, le bouton ▶ de la feuille de détail ouvre la modale d\'écoute de l\'extrait', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await new AdminPage(page).clickTab('Morceaux');
    await page.setViewportSize({ width: 375, height: 700 });

    await page.getByTestId('open-track').first().click();
    await page.getByTestId('detail-listen').click();

    // La feuille de détail du téléphone est aussi un dialog qui dit « Écouter l'extrait » : la modale d'écoute se reconnaît à son lecteur.
    // FakeDeezerHandler renvoie un extrait → lecteur prêt (bouton lecture/pause).
    const modal = page.getByRole('dialog').filter({ has: page.getByTestId('preview-toggle') });
    await expect(modal).toBeVisible();

    await modal.getByRole('button', { name: 'Fermer' }).click();
    await expect(modal).not.toBeVisible();
  });

  test('les actions de la ligne : écouter sans ouvrir le détail, modifier et supprimer en un clic', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await new AdminPage(page).clickTab('Morceaux');
    await admin.poolSearchInput().fill('Sabrina Carpenter');
    const item = admin.poolItem('Sabrina Carpenter');

    // Les actions sont à gauche de la ligne (case, lecture, modifier, supprimer, puis le menu « ⋯ »), avant le texte.
    const [listenBox, deleteBox, moreBox] = await Promise.all(['listen-track', 'delete-track', 'row-more'].map(id => item.getByTestId(id).boundingBox()));
    expect(listenBox!.x).toBeLessThan(deleteBox!.x);
    expect(deleteBox!.x + deleteBox!.width).toBeLessThanOrEqual(moreBox!.x);

    // Écouter : lecture dans la ligne, sans fenêtre ni feuille.
    await item.getByTestId('listen-track').click();
    await expect(item.getByTestId('listen-track')).toHaveAccessibleName('Mettre en pause');
    await expect(admin.trackDetail()).toHaveCount(0);
    await item.getByTestId('listen-track').click();
    await expect(item.getByTestId('listen-track')).toHaveAccessibleName('Écouter l\'extrait');

    // Modifier : la fenêtre s'ouvre depuis la ligne.
    await item.getByTestId('edit-track').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // Supprimer : la confirmation reste.
    await item.getByTestId('delete-track').click();
    await expect(admin.deleteModal()).toBeVisible();
  });

  test('sur téléphone, la feuille de détail est dans l\'adresse : Retour la ferme, un lien la rouvre', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await new AdminPage(page).clickTab('Morceaux');
    await page.setViewportSize({ width: 375, height: 700 });
    await expect(admin.trackDetail()).toHaveCount(0);

    await admin.poolSearchInput().fill('Coldplay');
    await admin.openTrack('Coldplay');
    await expect(page).toHaveURL(/morceau=\d+/);
    await expect(page.getByTestId('admin-detail-title')).toHaveText('Coldplay');

    await page.goBack();
    await expect(admin.trackDetail()).toHaveCount(0);
    await expect(page).not.toHaveURL(/morceau=/);

    await page.goForward();
    await expect(admin.trackDetail()).toBeVisible();

    // Un lien partagé rouvre la feuille ; la croix la ferme sans quitter l'admin.
    await page.reload();
    await expect(page.getByTestId('admin-detail-title')).toHaveText('Coldplay');
    await page.getByTestId('admin-detail-close').click();
    await expect(admin.trackDetail()).toHaveCount(0);
    await expect(page).toHaveURL(/\/admin\/catalogue/);
  });

  test('sur téléphone, Échap ferme la feuille de détail, et le focus y entre à l\'ouverture', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await new AdminPage(page).clickTab('Morceaux');
    await page.setViewportSize({ width: 375, height: 700 });

    await admin.poolSearchInput().fill('Coldplay');
    await admin.openTrack('Coldplay');
    await expect(admin.trackDetail().locator(':focus')).toHaveCount(1);
    await page.keyboard.press('Escape');

    await expect(admin.trackDetail()).toHaveCount(0);
  });

  test('sur téléphone, la feuille de détail prend tout l\'écran', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await new AdminPage(page).clickTab('Morceaux');
    await page.setViewportSize({ width: 375, height: 700 });

    await admin.poolSearchInput().fill('Coldplay');
    await admin.openTrack('Coldplay');

    const box = await admin.trackDetail().boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(375);
    expect(box!.height).toBeGreaterThanOrEqual(700);
    // Les actions font au moins 44 px de haut.
    const action = await page.getByTestId('detail-listen').boundingBox();
    expect(action!.height).toBeGreaterThanOrEqual(44);
  });

  test("sur téléphone, le pool est une liste de cartes : cibles de 44 px, « Tout cocher » et menu d'actions", async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await new AdminPage(page).clickTab('Morceaux');
    await page.setViewportSize({ width: 375, height: 700 });

    await expect(page.locator('table')).toHaveCount(0);
    await expect(page.getByTestId('pool-card').first()).toBeVisible();
    const box = await page.getByTestId('card-select').first().locator('xpath=ancestor::label').boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
    await expect(page.getByTestId('actions-menu')).toBeDisabled();

    await page.getByTestId('check-page').click();

    await expect(page.getByTestId('actions-menu')).toBeEnabled();
    await expect(page.getByTestId('card-select').first()).toBeChecked();
    await page.getByTestId('actions-menu').click();
    await page.getByTestId('deselect-all').click();
    await expect(page.getByTestId('actions-menu')).toBeDisabled();
  });

  test("« Tout cocher » de l'en-tête coche la page et le menu « Actions » le dit, la tuile donne jouables et tirables", async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await new AdminPage(page).clickTab('Morceaux');

    await expect(page.getByTestId('summary-playable')).toHaveText(/^[0-9]+$/);
    await expect(page.getByTestId('summary-drawable')).toHaveText(/^[0-9]+$/);
    await page.getByTestId('check-page').click();

    await expect(page.getByTestId('actions-menu')).toBeEnabled();
    await expect(page.getByTestId('actions-menu')).toContainText('15');
    await expect(page.locator('tbody input[type="checkbox"]:checked')).toHaveCount(15);
    await expect(page.getByTestId('selection-bar')).toHaveCount(0);
  });

  test('le menu « Actions » garde les actions de la sélection, sans barre flottante, et se referme à un choix', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await new AdminPage(page).clickTab('Morceaux');

    await page.getByTestId('check-page').click();
    await page.getByTestId('actions-menu').click();
    await expect(page.getByTestId('recheck-selection')).toBeVisible();
    await expect(page.getByTestId('delete-selection')).toBeVisible();
    await expect(page.getByTestId('deselect-all')).toBeVisible();

    await page.getByTestId('deselect-all').click();
    await expect(page.getByTestId('actions-menu-panel')).toHaveCount(0);
    await expect(page.locator('tbody input[type="checkbox"]:checked')).toHaveCount(0);
  });

  test('le menu « ⋯ » d\'une ligne propose les actions d\'un seul morceau, et Échap le ferme', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await new AdminPage(page).clickTab('Morceaux');
    await admin.poolSearchInput().fill('Sabrina Carpenter');

    await admin.poolItem('Sabrina Carpenter').getByTestId('row-more').click();
    await expect(page.getByTestId('row-recheck')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.getByTestId('row-more-menu')).toHaveCount(0);
  });

  test('sur PC, le pool n\'a pas de feuille : un clic sur la ligne n\'ouvre rien', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await new AdminPage(page).clickTab('Morceaux');

    await admin.poolSearchInput().fill('Coldplay');
    await admin.poolRow('Coldplay').getByRole('cell', { name: 'Coldplay', exact: true }).click();

    await expect(admin.trackDetail()).toHaveCount(0);
    await expect(page).not.toHaveURL(/morceau=/);
  });

  test('les compteurs du haut sont des filtres : « sans extrait » ne garde que les 5 morceaux sans extrait', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await new AdminPage(page).clickTab('Morceaux');
    const all = page.getByTestId('count-filter-all');
    await expect(all).toHaveAttribute('aria-pressed', 'true');

    await page.getByTestId('count-filter-missing').click();

    await expect(page.getByTestId('count-filter-missing')).toHaveAttribute('aria-pressed', 'true');
    await expect(all).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByRole('cell', { name: 'Manquante' })).toHaveCount(5);

    await all.click();
    await expect(all).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('tbody tr')).toHaveCount(15);
  });
});
