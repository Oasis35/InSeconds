import { test, expect } from '../fixtures/test';
import { AdminPage } from '../pages/admin.page';
import { GamePage } from '../pages/game.page';
import { BlindRoundPage } from '../pages/blind-round.page';

test.describe('Admin - défis de Jour', () => {
  test.beforeEach(async ({ api }) => {
    await api.reseed();
  });

  test('le calendrier liste les défis existants, le tableau du mois est sur la page Défi ; l\'ancien onglet Défis mène à Jour', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    // Le seed écrit un défi par jour où un morceau a servi (J-2, J-1, aujourd'hui, mais aussi J-5,
    // J-15, J-30…, cf. CatalogueSeed). Combien tombent dans le mois UTC courant dépend du jour : on les compte depuis l'API.
    const now = new Date();
    const monthPrefix = now.toISOString().slice(0, 7);
    const expectedCount = (await admin.apiGetChallengeDates()).filter(d => d.startsWith(monthPrefix)).length;

    await expect(page.getByRole('link', { name: /^Défis/ })).toHaveCount(0);
    // Le sélecteur de jour : chaque jour du mois entre le lancement du jeu et aujourd'hui se choisit (pas seulement ceux qui ont un défi).
    const launch = '2026-09-15';
    const firstOfMonth = launch > monthPrefix + '-01' ? launch : monthPrefix + '-01';
    const selectableDays = Number(now.toISOString().slice(8, 10)) - Number(firstOfMonth.slice(8, 10)) + 1;
    await page.getByTestId('day-picker-toggle').click();
    await expect(page.getByTestId('day-popover')).toBeVisible();
    await expect(page.getByTestId('calendar-day')).toHaveCount(selectableDays);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('day-popover')).toHaveCount(0);

    // Le tableau du mois n'est plus sur Jour : il est sur la page Défi.
    await expect(page.getByTestId('month-challenges')).toHaveCount(0);
    await expect(page.getByTestId('day-detail')).toBeVisible();

    // Les joueurs du jour, tous modes : chaque mode mène à sa page.
    await expect(page.getByTestId('day-players-total')).toContainText(/\d/);
    await expect(page.getByTestId('day-mode-playlists')).toHaveAttribute('href', '/admin/playlists');
    await page.getByTestId('day-mode-daily').click();
    await expect(page).toHaveURL(/\/admin\/historique\?mois=\d{4}-\d{2}$/);

    // Page Défi : une ligne par défi du mois ; un clic sur une ligne ouvre Jour sur ce jour.
    await page.goto('/admin/historique');
    await expect(page.getByTestId('challenge-table-row')).toHaveCount(expectedCount);
    // Le nom du mois ouvre la grille des mois : reprendre le mois courant l'écrit dans l'adresse.
    await page.getByTestId('month-label').click();
    await page.locator(`[data-month="${monthPrefix}"]`).click();
    await expect(page).toHaveURL(new RegExp(`/admin/historique\\?mois=${monthPrefix}$`));
    await page.getByTestId('challenge-table-row').first().click();
    await expect(page).toHaveURL(/\/admin\/dashboard\?jour=\d{4}-\d{2}-\d{2}$/);

    // Un mois passé (le seed a un défi il y a 30 jours ou plus) : Retour depuis Jour y revient, pas au mois en cours.
    await page.goto('/admin/historique');
    const currentLabel = await page.getByTestId('month-label').innerText();
    await page.getByTestId('month-previous').click();
    await expect(page).toHaveURL(/\?mois=\d{4}-\d{2}$/);
    const browsed = page.url();
    expect(browsed).not.toContain(monthPrefix);
    // L'adresse change avant l'écran : lire le mois sans attendre rendrait encore celui d'avant.
    await expect(page.getByTestId('month-label')).not.toHaveText(currentLabel);
    const browsedLabel = await page.getByTestId('month-label').innerText();
    await page.getByTestId('challenge-table-row').first().click();
    await expect(page).toHaveURL(/\/admin\/dashboard\?jour=/);
    await page.goBack();
    await expect(page).toHaveURL(browsed);
    await expect(page.getByTestId('month-label')).toHaveText(browsedLabel);

    await page.goto('/admin/defis?mois=' + monthPrefix);
    await expect(page).toHaveURL(/\/admin\/dashboard$/);
  });
});

// Recalcul des chiffres figés d'un défi : permis dès la veille, refusé pour le jour même.

test.describe('Admin - recalcul des stats', () => {
  const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

  test.beforeEach(async ({ api }) => {
    await api.reseed();
  });

  test('recalcule les stats d\'un défi fini et affiche la date du calcul', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    const day = daysAgo(2);
    await admin.openDay(day);

    const recompute = page.waitForResponse(r => r.url().endsWith(`/challenges/${day}/stats/recompute`));
    await admin.recomputeDay();
    expect((await recompute).status()).toBe(200);

    // Le seed fige peut-être déjà ce jour : c'est la date du calcul, aujourd'hui (heure locale du navigateur), qui compte.
    const now = new Date();
    const today = [now.getDate(), now.getMonth() + 1].map(n => String(n).padStart(2, '0')).join('/');
    await expect(admin.frozenLine()).toContainText(`Chiffres figés le ${today}`);
    await expect(admin.recomputeError()).toHaveCount(0);
    // L'entonnoir du jour, lu dans la photo figée, a son dénominateur écrit.
    await expect(page.getByTestId('funnel-started')).toBeVisible();
  });

  test('recalcule tous les jours figés d\'un clic et en donne le compte rendu', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await admin.openDay(daysAgo(2));

    const recomputeAll = page.waitForResponse(r => r.url().endsWith('/challenges/stats/recompute-all'));
    await admin.recomputeAllDays();
    expect((await recomputeAll).status()).toBe(200);

    // Aucun jour en échec ; le nombre de jours dépend du seed.
    await expect(page.getByTestId('recompute-all-result')).toContainText(/recalculés?, 0 en échec/);
    await expect(page.getByTestId('recompute-all-error')).toHaveCount(0);
  });

  test('refuse le recalcul d\'un jour encore ouvert (admin.day_not_over)', async ({ page }) => {
    const admin = new AdminPage(page);
    const today = daysAgo(0);
    // Le jour même n'a pas le bouton (la photo ne se fige que la veille) : on le fait apparaître en retouchant la liste
    // reçue, pour vérifier que l'API refuse quand même et que l'écran le dit.
    await page.route(/\/api\/admin\/daily\/challenges\/stats(\?|$)/, async route => {
      const response = await route.fetch();
      const body = await response.json() as { challenges: { date: string; canRecompute: boolean }[] };
      for (const c of body.challenges) {
        if (c.date.startsWith(today)) c.canRecompute = true;
      }
      await route.fulfill({ response, json: body });
    });
    await admin.goto();
    await admin.login();
    await admin.openDay(today);

    // Réponse lue au passage par page.route, comme dans answers-hidden : avec waitForResponse, Chromium peut avoir
    // libéré le corps quand on le lit (« Response body is not available… navigated away from », test instable).
    let recompute: { status: number; body: string } | undefined;
    await page.route(`**/challenges/${today}/stats/recompute`, async route => {
      const response = await route.fetch();
      const body = await response.text();
      recompute = { status: response.status(), body };
      await route.fulfill({ response, body });
    });

    await admin.recomputeDay();
    await expect.poll(() => recompute).toBeDefined();
    expect(recompute?.status).toBe(409);
    expect((JSON.parse(recompute?.body ?? '{}') as { code?: string }).code).toBe('admin.day_not_over');

    await expect(admin.recomputeError()).toHaveText("Ce jour n'est pas encore fini : les stats seront figées demain.");
  });

  test('le jour même n\'a pas de recalcul du jour : l\'entrée du menu est grisée, avec sa raison', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await admin.openDay(daysAgo(0));

    await admin.openDayMenu();
    await expect(page.getByTestId('recompute-link')).toBeDisabled();
    await expect(page.getByTestId('recompute-disabled-reason')).toBeVisible();
    await expect(page.getByTestId('recompute-all-link')).toBeEnabled();
  });

  test('la veille est figée dès la clôture : son recalcul est permis', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await admin.openDay(daysAgo(1));

    await admin.openDayMenu();
    await expect(page.getByTestId('recompute-link')).toBeEnabled();
    await expect(page.getByTestId('recompute-disabled-reason')).toHaveCount(0);
  });
});

test.describe('Admin - Jour : navigation et demain', () => {
  const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

  test.beforeEach(async ({ api }) => {
    await api.reseed();
  });

  test('changer de jour empile l\'adresse : Retour revient au jour d\'avant', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    const before = daysAgo(2);
    await admin.openDay(before);
    // Un jour passé affiche sa date `aaaa-mm-jj` sous son nom : c'est elle qu'on lit, une fois le jour chargé.
    const selected = page.getByTestId('dashboard-selected-day');
    await expect(selected).toContainText(before);

    await page.getByTestId('day-previous').click();
    await expect(page).toHaveURL(/[?&]jour=\d{4}-\d{2}-\d{2}/);
    await expect(page).not.toHaveURL(new RegExp(`[?&]jour=${before}`));
    await expect(selected).not.toContainText(before);

    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`[?&]jour=${before}`));
    await expect(selected).toContainText(before);
  });

  test('la carte « Demain » a quitté Jour', async ({ page }) => {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();

    await expect(page.getByTestId('day-card')).toBeVisible();
        await expect(page.getByTestId('admin-dashboard-page').getByTestId('tomorrow-readiness')).toHaveCount(0);
  });
});

test.describe('Admin - indicateur joueurs / ID navigateur', () => {
  test('affiche l\'ID du navigateur sur l\'écran de connexion et permet de le copier', async ({ page, api }) => {
    await api.reseed();
    const admin = new AdminPage(page);
    await admin.goto();

    // Visible avant même la connexion - le cookie authToken est posé dès le chargement de l'app.
    await expect(admin.browserIdShort()).toBeVisible();
    const shortId = await admin.browserIdShort().textContent();
    expect(shortId).toMatch(/^[0-9a-f]{8}$/);

    await admin.browserIdCopyButton().click();
    await expect(page.getByText('Copié !')).toBeVisible();

    const clipText = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipText).toMatch(/^[0-9a-f-]{36}$/i);
    expect(clipText.slice(0, 8)).toBe(shortId);
  });

  test('le joueur qui vient de jouer apparaît en surbrillance "toi" dans le détail du jour de Jour', async ({ page, api }) => {
    await api.reset();
    await page.clock.install({ time: Date.now() });

    const game = new GamePage(page);
    await game.playFullGame(new BlindRoundPage(page));

    const admin = new AdminPage(page);
    await admin.goto();
    const browserShortId = await admin.browserIdShort().textContent();
    expect(browserShortId).toMatch(/^[0-9a-f]{8}$/);

    await admin.login();

    const today = new Date().toISOString().slice(0, 10);
    const todayRow = await admin.challengeRow(today);
    const youChip = todayRow.getByRole('button', { name: /toi/ });
    await expect(youChip).toBeVisible();
    // login-as-admin fait de l'invité qui vient de jouer le compte AdminE2E (comme un premier lien
    // magique), le chip montre donc son pseudo ; l'identifiant complet reste dans l'infobulle.
    await expect(youChip).toContainText('AdminE2E');
    await expect(youChip).toHaveAttribute('title', new RegExp(`^${browserShortId}`));

    // Clic gauche = surbrillance croisée : le chip reçoit un anneau (box-shadow non nul).
    await youChip.click();
    await expect(youChip).not.toHaveCSS('box-shadow', 'none');

    // Clic droit = copie l'ID complet (le clic gauche sert à la surbrillance croisée).
    await youChip.click({ button: 'right' });
    await expect(todayRow.getByText('Copié !')).toBeVisible();

    const clipText = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipText).toHaveLength(36);
    expect(clipText.slice(0, 8)).toBe(browserShortId);
  });

  test('l\'icône d\'un morceau ouvre la pop-up histogramme (avec les chiffres)', async ({ page, api }) => {
    await api.reset();
    await page.clock.install({ time: Date.now() });

    const game = new GamePage(page);
    await game.playFullGame(new BlindRoundPage(page));

    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();

    const today = new Date().toISOString().slice(0, 10);
    const todayRow = await admin.challengeRow(today);

    const chartIcon = todayRow.getByRole('button', { name: /répartition des temps/i }).first();
    await chartIcon.click();

    const chart = page.getByTestId('guess-time-chart');
    await expect(chart).toBeVisible();
    // Vue admin → les chiffres au-dessus des barres sont affichés.
    await expect(chart.locator('[data-bucket] span')).toHaveCount(8);

    await page.keyboard.press('Escape');
    await expect(chart).toBeHidden();
  });
});
