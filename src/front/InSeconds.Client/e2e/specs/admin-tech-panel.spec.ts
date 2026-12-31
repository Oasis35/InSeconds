import { test, expect } from '../fixtures/test';
import { AdminPage } from '../pages/admin.page';

test.describe('Admin - panneau technique', () => {
  test.beforeEach(async ({ api }) => {
    await api.reseed();
  });

  test('le panneau technique montre le déploiement, les tâches de la nuit et la CI, sans onglet Actions', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();

    await admin.openSystem();
    const panel = admin.techPanel();
    // Build local : aucun commit connu, le verdict le dit.
    await expect(panel.getByTestId('deployment-verdict')).toContainText('Commits inconnus (build local)');
    // Les commits sont repliés sous le verdict, et se déplient au clic.
    await expect(panel.getByTestId('deployment-commits')).toHaveCount(0);
    await panel.getByTestId('deployment-verdict').click();
    await expect(panel.getByTestId('deployment-commits')).toContainText('Front');
    // Les tâches sont en pause dans l'hôte de test : aucune n'a tourné.
    await expect(panel.getByTestId('nightly-job')).toHaveCount(8);
    await expect(panel.getByTestId('nightly-job').first()).toContainText('Extraits');
    // Les passages des notifications : aucun n'a tourné, la fenêtre de relance montre ceux que l'API déclare (personne n'est abonné).
    await expect(panel.getByTestId('no-notification-run')).toBeVisible();
    await panel.getByTestId('notification-relaunch').click();
    const dialog = page.getByRole('dialog', { name: 'Relancer un passage' });
    await expect(dialog.getByRole('radio')).toHaveCount(2);
    await expect(dialog.getByRole('radio', { name: /Matin/ })).toBeChecked();
    await dialog.getByRole('button', { name: 'Annuler' }).click();
    await expect(panel.getByRole('link', { name: 'Hangfire' })).toHaveAttribute('href', /\/jobs$/);
    await expect(panel.getByTestId('ci-line')).toHaveCount(2);
    // Build local : ni sauvegarde ni tâche attendues, donc rien à signaler en tête de page.
    await expect(panel.getByTestId('system-no-alert')).toBeVisible();
    await expect(panel.getByTestId('system-alert')).toHaveCount(0);
    await expect(admin.tab('Actions')).toHaveCount(0);
  });

  test('le panneau technique montre l\'état du catalogue et le défi de demain ; Morceaux trie les moins trouvés', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();

    await admin.openSystem();
    const panel = admin.techPanel();
    await expect(panel.getByTestId('tech-catalogue')).toContainText('Actifs sans extrait');
    await expect(panel.getByTestId('tech-catalogue')).toContainText("Sans forme d'onde");
    // Le pool des E2E a 50 morceaux jouables et 7 jours de cooldown : le défi de demain a de quoi être tiré.
    await expect(panel.getByTestId('next-challenge')).toContainText(/Demain\s*prêt · \d+ tirables/);

    await admin.clickTab('Morceaux');
    await page.getByTestId('sort-hardest').click();
    await expect(page.getByTestId('sort-hardest')).toHaveAttribute('aria-pressed', 'true');
    await expect(admin.poolColumnHeader('Trouvé au Défi')).toHaveAttribute('aria-sort', 'ascending');
  });

  test('PC : « Demain » n\'est ni dans le rail ni dans la page Système', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();

    await admin.openSystem();
    await expect(page.getByTestId('admin-rail').getByTestId('tomorrow-readiness')).toHaveCount(0);
    await expect(page.getByTestId('system-page').getByTestId('tomorrow-readiness')).toHaveCount(0);
  });

  test('les anciennes adresses de l\'onglet Actions mènent aux Morceaux', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();

    await page.goto('/admin/actions');
    await expect(page).toHaveURL(/\/admin\/catalogue$/);
  });
});
