import { Browser, Locator, Page } from '@playwright/test';
import { test, expect } from '../fixtures/test';
import { BlindRoundPage } from '../pages/blind-round.page';
import { GamePage } from '../pages/game.page';
import { loginAsPlayer } from '../fixtures/player-login';

// La carte amis de l'accueil, sous la carte du défi : « Créer un groupe » pour un compte sans groupe (rien pour un invité) ; pour un
// membre, qui a joué dans son groupe tant que son défi reste à faire (sans scores), puis le haut du classement du jour une fois le défi fait.

/** Un autre joueur dans son propre navigateur, avec les mêmes réglages de test que `page`. */
async function otherPlayer(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  await context.addInitScript(() => {
    (window as { __disableAnimations?: boolean }).__disableAnimations = true;
    (window as { __disableHealthPolling?: boolean }).__disableHealthPolling = true;
    try {
      localStorage.setItem('lang', 'fr');
      localStorage.setItem('inseconds.announce.groups.closed', '1');
      localStorage.setItem('inseconds.announce.groups.rankingSeen', '1');
    } catch {
      // localStorage indisponible - ignore
    }
  });
  return context.newPage();
}

test.describe("Accueil : la carte amis", () => {
  test.beforeEach(async ({ api }) => {
    await api.reset();
  });

  test("un invité : pas de carte amis (groupes et classements exigent un compte)", async ({ page }) => {
    const game = new GamePage(page);
    await game.goto();
    await game.waitForWelcome();

    await expect(page.getByTestId('friends-card')).toHaveCount(0);
  });

  test("un compte sans groupe : « Créer un groupe » ouvre la création", async ({ page }) => {
    await new GamePage(page).gotoAsNewPlayer('nina-accueil@e2e.test', 'NinaAccueil');

    const card = page.getByTestId('friends-card');
    await expect(card).toHaveAttribute('data-kind', 'no_group');
    await card.getByTestId('friends-card-create').click();
    await expect(page).toHaveURL(/\/ranking\/new$/);
  });

  test("un membre : qui a joué avant son défi, sans scores ; le classement du jour après", async ({ page, browser }) => {
    test.slow();

    // Léa crée « Les potes », Tom le rejoint par le lien et joue le défi du jour.
    await loginAsPlayer(page, 'lea-accueil@e2e.test', 'LeaAccueil');
    const created = await page.request.post('/api/social/groups', { data: { name: 'Les potes' } });
    expect(created.ok()).toBe(true);
    const group = (await created.json()) as { id: number; inviteCode: string };

    const friendPage = await otherPlayer(browser);
    await loginAsPlayer(friendPage, 'tom-accueil@e2e.test', 'TomAccueil');
    expect((await friendPage.request.post(`/api/social/invitations/${group.inviteCode}/join`)).ok()).toBe(true);
    await friendPage.clock.install({ time: Date.now() });
    await new GamePage(friendPage).playFullGame(new BlindRoundPage(friendPage));
    await friendPage.context().close();

    // Avant son défi : le groupe, « TomAccueil a joué », la tuile « 1/2 », un rond nommé par membre, aucun score.
    const game = new GamePage(page);
    await game.goto();
    await game.waitForWelcome();
    const card = page.getByTestId('friends-card');
    await expect(card).toHaveAttribute('data-kind', 'pending');
    await expect(card.getByTestId('friends-card-title')).toHaveText('Les potes');
    // Un seul groupe : son nom se lit en entier.
    expect(await card.getByTestId('friends-card-title').evaluate(el => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
    await expect(card.getByTestId('friends-card-played')).toHaveText('TomAccueil a joué');
    await expect(card.getByTestId('friends-card-tile')).toHaveAccessibleName('1 sur 2 a joué');
    await expect(card.getByTestId('friends-card-member')).toHaveCount(2);
    await expect(card.locator('[data-testid="friends-card-member"][data-played="true"]')).toHaveCount(1);
    await expect(card.getByTestId('friends-card-score')).toHaveCount(0);

    // Son défi fini, la carte suit : les deux lignes du classement du jour, la sienne marquée.
    await page.clock.install({ time: Date.now() });
    await game.playFullGame(new BlindRoundPage(page));
    await expect(card).toHaveAttribute('data-kind', 'revealed');
    await expect(card.getByTestId('friends-card-title')).toHaveText('Les potes');
    await expect(card.getByTestId('friends-card-ranking')).toHaveAccessibleName('Voir tout le classement');
    await expect(card.getByTestId('friends-card-row')).toHaveCount(2);
    await expect(card.locator('[data-testid="friends-card-row"][data-me="true"]')).toHaveCount(1);

    // Toucher la liste ouvre le classement du jour de ce groupe, comme le podium.
    await card.getByTestId('friends-card-open').click();
    await expect(page).toHaveURL(new RegExp(`/ranking\\?group=${group.id}&period=today$`));
  });

  test("dans plusieurs groupes : un nom de groupe change le groupe de la carte, que le podium ouvre", async ({ page }) => {
    await loginAsPlayer(page, 'zoe-accueil@e2e.test', 'ZoeAccueil');
    const first = await page.request.post('/api/social/groups', { data: { name: 'Les potes' } });
    const second = await page.request.post('/api/social/groups', { data: { name: 'Le bureau' } });
    expect(first.ok() && second.ok()).toBe(true);
    const other = (await second.json()) as { id: number };

    const game = new GamePage(page);
    await game.goto();
    await game.waitForWelcome();
    const card = page.getByTestId('friends-card');
    await expect(card.getByTestId('friends-card-title')).toHaveText('Les potes');

    // Les noms gardent leur ordre ; le trait est sous celui de la carte.
    const names = card.getByTestId('friends-card-groups').getByRole('button');
    await expect(names).toHaveText(['Les potes', 'Le bureau']);

    // Un toucher sur l'autre nom : la carte passe au groupe, et le lien du classement le suit.
    await card.getByTestId(`friends-card-group-${other.id}`).click();
    await expect(card.getByTestId('friends-card-title')).toHaveText('Le bureau');
    await expect(card.getByTestId('friends-card-ranking')).toHaveAttribute('href', new RegExp(`group=${other.id}$`));
    await expect(card.getByTestId('friends-card-invite')).toBeVisible();
    await expect(names).toHaveText(['Les potes', 'Le bureau']);
    const middle = async (locator: Locator) => { const box = (await locator.boundingBox())!; return Math.round(box.x + box.width / 2); };
    await expect.poll(async () => Math.abs((await middle(card.getByTestId('group-line'))) - (await middle(names.nth(1).getByTestId('friends-card-name'))))).toBeLessThanOrEqual(2);

    // Le choix est gardé : au rechargement la carte montre encore ce groupe.
    await page.reload();
    await game.waitForWelcome();
    await expect(page.getByTestId('friends-card').getByTestId('friends-card-title')).toHaveText('Le bureau');

    await page.getByTestId('friends-card').getByTestId('friends-card-ranking').click();
    await expect(page).toHaveURL(new RegExp(`/ranking\\?group=${other.id}$`));
  });
});
