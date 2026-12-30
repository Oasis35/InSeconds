import { Browser, Page, expect } from '@playwright/test';
import { ApiTestClient } from '../fixtures/api-client';
import { loginAsPlayer } from '../fixtures/player-login';
import { test } from '../fixtures/test';
import { BlindRoundPage } from '../pages/blind-round.page';
import { openOtherDevice } from '../pages/login.page';

// Le live à deux, Tom sur ordinateur (trois colonnes) et Zoé sur téléphone : chacun ne voit l'autre qu'une fois qu'il a répondu lui-même.

/** Un testeur sur son propre appareil. */
async function arriveAs(browser: Browser, api: ApiTestClient, pseudo: string): Promise<Page> {
  const page = await openOtherDevice(browser);
  await page.addInitScript(() => {
    (window as { __disableAnimations?: boolean }).__disableAnimations = true;
    (window as { __disableHealthPolling?: boolean }).__disableHealthPolling = true;
  });
  await page.clock.install({ time: Date.now() });
  const playerId = await loginAsPlayer(page, `${pseudo.toLowerCase()}@e2e.test`, pseudo);
  await api.grantPermission(playerId, 'players.tester');
  return page;
}

test.describe('Live à deux', () => {
  test.beforeEach(async ({ api }) => {
    await api.reset();
    // Un compte à rebours qui laisse aux deux le temps de monter avant le premier départ.
    // En direct : les états arrivent par le WebSocket, la relecture n'étant plus qu'un filet.
    await api.setLive(true, 8, true);
  });

  test.afterAll(async () => {
    await new ApiTestClient().setLive(false);
  });

  test('l\'autre joueur apparaît après sa propre réponse, et le morceau suivant attend tout le monde', async ({ browser, api }) => {
    const tom = await arriveAs(browser, api, 'TomLive');
    const zoe = await arriveAs(browser, api, 'ZoeLive');
    await zoe.setViewportSize({ width: 390, height: 844 });
    // Ils ont un groupe en commun, d'avant le Live : l'un est un ami pour l'autre.
    const group = (await (await tom.request.post('/api/social/groups', { data: { name: 'Les potes' } })).json()) as { inviteCode: string };
    expect((await zoe.request.post(`/api/social/invitations/${group.inviteCode}/join`)).ok()).toBe(true);
    for (const page of [tom, zoe]) {
      await page.goto('/live');
      await expect(page.getByTestId('live-board-button')).toBeVisible();
    }
    // Le direct passe bien par le WebSocket, à travers le proxy : un état y arrive.
    const pushed = tom.waitForEvent('websocket', ws => ws.url().includes('/api/live/hub'))
      .then(ws => ws.waitForEvent('framereceived', frame => String(frame.payload).includes('"state"')));
    await tom.getByTestId('live-board-button').click();
    // Pas encore rejoint, Zoé voit déjà qui joue.
    await expect(zoe.getByTestId('live-riders')).toContainText('TomLive');
    await zoe.getByTestId('live-board-button').click();
    await pushed;
    const tomRound = new BlindRoundPage(tom);
    const zoeRound = new BlindRoundPage(zoe);
    await expect(tomRound.answerInput).toBeVisible({ timeout: 25_000 });
    await expect(zoeRound.answerInput).toBeVisible({ timeout: 10_000 });

    const heights = async () => [await zoe.locator('app-round-player').boundingBox(), await zoeRound.answerInput.boundingBox()];
    const before = await heights();
    const tomPlayer = await tom.locator('app-round-player').boundingBox();
    // Sur ordinateur, le classement est là dès la première seconde, sans rien dire du morceau.
    await expect(tom.getByTestId('live-left').getByTestId('live-other')).toHaveAttribute('data-state', 'searching');
    await expect(tom.getByTestId('live-arrivals-text')).toBeVisible();
    // Tom répond : il voit que Zoé cherche encore. Zoé ne voit rien de lui.
    await tomRound.submitEmpty();
    const zoeLine = tom.getByTestId('live-other');
    await expect(zoeLine).toContainText('ZoeLive');
    await expect(zoeLine).toHaveAttribute('data-state', 'searching');
    await expect(tom.getByTestId('live-waiting-others')).toBeVisible();
    // Zoé sait que Tom a répondu, rien de plus.
    await expect(zoe.getByTestId('live-riders')).toContainText('TomLive');
    await expect(zoe.getByTestId('live-answers')).toContainText('1');
    // Le direct s'écrit sous la saisie : ni le lecteur ni le champ n'ont bougé.
    expect(await heights()).toEqual(before);
    expect((await zoe.getByTestId('live-riders').boundingBox())!.y).toBeGreaterThan(before[1]!.y);
    await expect(zoe.getByTestId('live-others')).toHaveCount(0);

    // Zoé répond à son tour : chacun voit l'autre, et le compte à rebours part pour les deux.
    await zoeRound.submitEmpty();
    await expect(zoe.getByTestId('live-other')).toContainText('TomLive');
    await expect(zoe.getByTestId('live-other')).toHaveAttribute('data-outcome', 'missed');
    await expect(zoeLine).toHaveAttribute('data-state', 'done');
    // Rien de trouvé pour l'un comme pour l'autre : à égalité.
    await expect(zoe.getByTestId('live-standing')).toContainText('1er');
    await expect(tom.getByTestId('live-next')).toBeVisible();
    await expect(zoe.getByTestId('live-next')).toBeVisible();

    // Une réaction de Tom arrive chez Zoé.
    await tom.getByTestId('live-right').getByTestId('live-react-bravo').click();
    await expect(tom.getByTestId('live-feed-line')).toHaveCount(1);
    await expect(tom.getByTestId('live-react-bravo')).toHaveAttribute('aria-pressed', 'true');
    await expect(zoe.getByTestId('live-other-reaction')).toBeVisible();

    // Son vote sur le morceau reste à lui : Zoé ne voit pas le sien s'allumer.
    await tom.getByTestId('live-vote-less').click();
    await expect(tom.getByTestId('live-vote-less')).toHaveAttribute('aria-pressed', 'true');
    await expect(zoe.getByTestId('live-vote-less')).toHaveAttribute('aria-pressed', 'false');

    // Morceau suivant : Zoé répond la première, son rond arrive au-dessus du lecteur de Tom, qui ne bouge pas.
    await expect(tomRound.answerInput).toBeVisible({ timeout: 25_000 });
    await expect(zoeRound.answerInput).toBeVisible({ timeout: 10_000 });
    expect((await tom.locator('app-round-player').boundingBox())!.y).toBe(tomPlayer!.y);
    await zoeRound.submitEmpty();
    await expect(tom.getByTestId('live-arrivals').locator('app-live-avatar')).toHaveCount(1);
    await expect(zoeLine).toHaveAttribute('data-state', 'answered');
    expect((await tom.locator('app-round-player').boundingBox())!.y).toBe(tomPlayer!.y);

    // À l'accueil, un ami qui joue se lit par son nom, même seul.
    await tom.getByTestId('live-leave').click();
    await expect(tom.getByTestId('live-entry-players')).toContainText('ZoeLive');
    await zoe.getByTestId('live-leave').click();
    await tom.context().close();
    await zoe.context().close();
  });
});
