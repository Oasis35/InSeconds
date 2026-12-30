import { Page, expect } from '@playwright/test';
import { test } from '../fixtures/test';
import { loginAsPlayer } from '../fixtures/player-login';
import { times } from '../fixtures/sequence';
import { ApiTestClient } from '../fixtures/api-client';
import { BlindRoundPage } from '../pages/blind-round.page';
import { openOtherDevice } from '../pages/login.page';

// Le Blind test maison : un testeur colle une playlist Deezer (le faux Deezer en a douze morceaux), le serveur en tire cinq, le lien `/p/<code>` se joue
// comme le défi du jour (invité compris, partie reprise après un rechargement) et la fin se termine sur « Tirer 5 autres » pour le créateur seulement.

const PLAYLIST_LINK = 'https://www.deezer.com/fr/playlist/424242';

/** Un testeur connecté qui crée un défi sur la playlist du faux Deezer : la page montre le défi prêt. */
async function createChallenge(page: Page, api: ApiTestClient): Promise<void> {
  const playerId = await loginAsPlayer(page, 'testeur-playlists@e2e.test', 'TesteurPlaylists');
  await api.grantPermission(playerId, 'players.tester');
  await page.goto('/playlists/new');
  await page.getByTestId('new-challenge-input').fill(PLAYLIST_LINK);
  await page.getByTestId('new-challenge-submit').click();
  await expect(page.getByTestId('challenge-ready')).toBeVisible();
}

/** Le code du lien `/p/<code>` où la page se trouve. */
function codeOf(page: Page): string {
  const code = /\/p\/([^/?#]+)/.exec(page.url())?.[1];
  if (!code) throw new Error(`Pas de lien de défi dans ${page.url()}`);
  return code;
}

/** Joue `count` morceaux à réponse vide, au premier palier. */
async function playTracks(round: BlindRoundPage, count: number): Promise<void> {
  await times(count, () => round.playRound(0.5));
}

/** « Jouer » sur le défi prêt : la playlist du faux Deezer est petite (12 morceaux), la carte le dit sans bloquer. */
async function playAnyway(page: Page): Promise<void> {
  await expect(page.getByTestId('challenge-small')).toBeVisible();
  await page.getByTestId('challenge-play').click();
}

test.describe('Blind test maison', () => {
  test.beforeEach(async ({ api }) => {
    await api.reset();
  });

  test('un testeur crée un défi, le joue, voit la fin et tire 5 autres en un tap', async ({ page, api }) => {
    await page.clock.install({ time: Date.now() });
    await createChallenge(page, api);
    await expect(page.getByTestId('challenge-title')).toHaveText('Road trip E2E');

    await playAnyway(page);
    await expect(page).toHaveURL(/\/p\/[A-Z0-9]+$/);
    const firstCode = codeOf(page);
    // Le créateur ne repasse pas par l'écran d'arrivée : le jeu part sur le premier morceau.
    await expect(page.getByTestId('play-arrival')).toHaveCount(0);

    const header = page.getByTestId('play-header-count');
    await expect(header).toHaveAttribute('data-current', '1');
    await expect(header).toHaveAttribute('data-total', '5');
    await expect(page.getByTestId('round-abandon')).toBeVisible();
    await playTracks(new BlindRoundPage(page), 5);

    // La fin : le cadre de la carte du jour, une barre par morceau, le détail ouvert d'office, jamais d'emoji affiché.
    const end = page.getByTestId('play-ended');
    await expect(end).toBeVisible();
    await expect(end.getByTestId('play-end-title')).toHaveText('Road trip E2E');
    await expect(end.getByTestId('play-total')).toBeVisible();
    await expect(end.getByTestId('play-bar')).toHaveCount(5);
    await expect(end.getByTestId('play-detail')).toBeVisible();
    await expect(end.getByTestId('play-home')).toBeVisible();
    // Le record du créateur n'apparaît qu'une fois des points marqués (couvert par play-end.component.spec) ; un ami n'en voit rien (testé plus bas).
    await expect(end).not.toContainText(/[✅❌]/u);

    // « Tirer 5 autres » : un nouveau lien, et la partie suivante démarre tout de suite sur le premier morceau.
    await end.getByTestId('play-redraw').click();
    await expect(page.getByTestId('play-header-count')).toHaveAttribute('data-current', '1');
    await expect(page).toHaveURL(/\/p\/[A-Z0-9]+$/);
    expect(codeOf(page)).not.toBe(firstCode);
    await expect(page.getByTestId('play-ended')).toHaveCount(0);
  });

  test('je reviens sur l\'écran : ma playlist est listée, ▶ ouvre le jeu sur le premier morceau sans recoller le lien', async ({ page, api }) => {
    await createChallenge(page, api);
    await page.goto('/playlists/new');

    // Une playlist déjà collée : le champ reste en haut, la liste dessous.
    await expect(page.getByTestId('new-challenge')).toBeVisible();
    await expect(page.getByTestId('mine-row')).toHaveCount(1);
    await expect(page.getByTestId('row-title')).toHaveText('Road trip E2E');
    // La ligne dit le total seul ; le « i » apparaît puisque cinq titres ont déjà été tirés.
    await page.getByTestId('row-menu').click();
    await expect(page.getByTestId('info-body')).toContainText('5');
    // Un problème se signale de là : le mail part (faux expéditeur de l'hôte de test), le merci remplace le champ, et « Fermer » ramène au « i ».
    await page.getByTestId('info-report').click();
    await page.getByTestId('report-text').fill('Il manque des titres');
    await page.getByTestId('report-send').click();
    await expect(page.getByTestId('report-sent')).toBeVisible();
    await page.getByTestId('report-close').click();
    await expect(page.getByTestId('report-close')).toHaveCount(0);
    await page.getByTestId('info-close').click();
    await expect(page.getByTestId('info-body')).toHaveCount(0);

    await page.getByTestId('row-play').click();
    await expect(page).toHaveURL(/\/p\/[A-Z0-9]+$/);
    await expect(page.getByTestId('play-header-count')).toHaveAttribute('data-current', '1');
    await expect(page.getByTestId('play-arrival')).toHaveCount(0);
  });

  test('l\'accueil propose de rejouer sa playlist d\'un tap, sans recoller le lien', async ({ page, api }) => {
    await createChallenge(page, api);
    await page.goto('/');

    const recent = page.getByTestId('playlists-tile-recent');
    await expect(recent).toBeVisible();
    await expect(recent.getByTestId('cover-title')).toHaveText('Road trip E2E');
    await recent.getByTestId('cover-play').click();

    await expect(page).toHaveURL(/\/p\/[A-Z0-9]+$/);
    await expect(page.getByTestId('play-header-count')).toHaveAttribute('data-current', '1');
    await expect(page.getByTestId('play-arrival')).toHaveCount(0);
  });

  test('un lien collé dans la tuile de l\'accueil crée le défi : une petite playlist passe par « Défi prêt »', async ({ page, api }) => {
    const playerId = await loginAsPlayer(page, 'testeur-tuile@e2e.test', 'TesteurTuile');
    await api.grantPermission(playerId, 'players.tester');
    await page.goto('/');

    await page.getByTestId('playlists-tile-paste').click();
    await page.getByTestId('playlists-tile-input').fill(PLAYLIST_LINK);
    await page.getByTestId('playlists-tile-submit').click();

    await expect(page).toHaveURL(/\/playlists\/new$/);
    await expect(page.getByTestId('challenge-ready')).toBeVisible();
    await expect(page.getByTestId('challenge-title')).toHaveText('Road trip E2E');
  });

  test('avec une playlist, la tuile de l\'accueil ajoute un lien par le rond « Ajouter » au bout de la bande, qui ouvre le champ dans un panneau bas', async ({ page, api }) => {
    await createChallenge(page, api);
    await page.goto('/');

    const tile = page.getByTestId('playlists-tile');
    await expect(page.getByTestId('playlists-tile-input')).toHaveCount(0);
    // Le rond tient dans la bande : la ligne du bas ne répète pas « Ajouter ».
    await expect(tile.getByTestId('playlists-tile-add')).toBeHidden();
    await tile.getByTestId('playlists-tile-add-circle').click();
    await expect(page.getByTestId('playlists-tile-input')).toBeVisible();

    await page.getByTestId('playlists-tile-cancel').click();
    await expect(page.getByTestId('playlists-tile-input')).toHaveCount(0);
    await tile.getByTestId('playlists-tile-add-circle').click();
    await page.getByTestId('playlists-tile-input').fill(PLAYLIST_LINK);
    await page.getByTestId('playlists-tile-submit').click();

    await expect(page).toHaveURL(/\/playlists\/new$/);
    await expect(page.getByTestId('challenge-ready')).toBeVisible();
  });

  test('le rond « Ajouter » ne finit la bande que s\'il s\'y voit sans défiler, sinon « Ajouter » est sous la bande', async ({ page, api }) => {
    await createChallenge(page, api);
    // Trois playlists : la même, rendue trois fois sous d'autres codes.
    await page.route(/\/api\/playlists\/mine/, async route => {
      const response = await route.fetch();
      const view = await response.json();
      await route.fulfill({ response, json: { ...view, playlists: ['A', 'B', 'C'].map(code => ({ ...view.playlists[0], code })) } });
    });
    const circle = page.getByTestId('playlists-tile-add-circle');
    const line = page.getByTestId('playlists-tile-add');

    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/');
    await expect(page.getByTestId('cover-play')).toHaveCount(3);
    await expect(line).toBeVisible();
    await expect(circle).toBeHidden();

    await page.setViewportSize({ width: 412, height: 800 });
    await expect(circle).toBeInViewport({ ratio: 1 });
    await expect(line).toBeHidden();
  });

  test('« Abandonner » demande une confirmation, close la partie et le lien rouvert rend la fin', async ({ page, api }) => {
    await page.clock.install({ time: Date.now() });
    await createChallenge(page, api);
    await playAnyway(page);
    const round = new BlindRoundPage(page);
    await playTracks(round, 1);

    await page.getByTestId('round-abandon').click();
    await page.getByTestId('confirm-yes').click();

    await expect(page.getByTestId('play-ended')).toBeVisible();
    // Un nouvel onglet, pas un rechargement : celui-ci garde l'état d'historique `autoStart` (même pour un `goto` de la même adresse) et rouvrirait la partie sans passer par l'arrivée.
    const reopened = await page.context().newPage();
    await reopened.goto(page.url());
    await expect(reopened.getByTestId('play-title')).toBeVisible();
    await reopened.getByTestId('play-start').click();
    await expect(reopened.getByTestId('play-ended')).toBeVisible();
  });

  test('un invité joue le lien, reprend sa partie après un rechargement, et la fin n\'a pas « Tirer 5 autres »', async ({ page, browser, api }) => {
    await createChallenge(page, api);
    await playAnyway(page);
    await expect(page).toHaveURL(/\/p\/[A-Z0-9]+$/);
    const code = codeOf(page);

    const guest = await openOtherDevice(browser);
    await guest.clock.install({ time: Date.now() });
    const link = `${new URL(page.url()).origin}/p/${code}`;
    await guest.goto(link);

    // Arrivée : le défi se lit sans rien écrire (pas de cookie joueur tant qu'on n'a pas cliqué sur « Jouer »).
    await expect(guest.getByTestId('play-title')).toHaveText('Road trip E2E');
    expect((await guest.context().cookies()).some(c => c.name === 'inseconds')).toBe(false);
    await guest.getByTestId('play-start').click();
    // Le cookie arrive avec l'identité invitée, un peu après le clic.
    await expect.poll(async () => (await guest.context().cookies()).some(c => c.name === 'inseconds')).toBe(true);

    const round = new BlindRoundPage(guest);
    await playTracks(round, 2);
    await expect(guest.getByTestId('play-header-count')).toHaveAttribute('data-current', '3');

    // Rechargement : « Jouer » reprend au morceau en cours.
    await guest.reload();
    await guest.getByTestId('play-start').click();
    await expect(guest.getByTestId('play-header-count')).toHaveAttribute('data-current', '3');
    await playTracks(round, 3);

    const end = guest.getByTestId('play-ended');
    await expect(end).toBeVisible();
    await expect(end.getByTestId('play-bar')).toHaveCount(5);
    await expect(end.getByTestId('play-redraw')).toHaveCount(0);
    // L'ami a une suite : le défi du jour, et un lien discret pour garder ses parties (il est invité).
    await expect(end.getByTestId('play-daily')).toBeVisible();
    await expect(end.getByTestId('play-account')).toBeVisible();

    // Une partie finie se relit : le lien rouvert rend la fin, sans manche.
    await guest.reload();
    await guest.getByTestId('play-start').click();
    await expect(guest.getByTestId('play-ended')).toBeVisible();
    await expect(guest.getByTestId('play-redraw')).toHaveCount(0);
    await expect(guest.getByTestId('play-progress')).toHaveCount(0);
    await guest.context().close();
  });

  test('un testeur compose une playlist à la main, la nomme, puis tire 5 autres dans son pool', async ({ page, api }) => {
    const playerId = await loginAsPlayer(page, 'testeur-maison@e2e.test', 'TesteurMaison');
    await api.grantPermission(playerId, 'players.tester');
    await page.goto('/playlists/new');
    await page.getByTestId('new-challenge-compose').click();

    await page.getByTestId('compose-query').fill('maison-test');
    await page.getByTestId('compose-search').click();
    await expect(page.getByTestId('compose-hit')).toHaveCount(6);
    await expect(page.getByTestId('compose-create')).toBeDisabled();
    for (let i = 0; i < 6; i++) await page.getByTestId('compose-add').first().click();
    await expect(page.getByTestId('compose-selected')).toHaveCount(6);
    await page.getByTestId('compose-title').fill('Mes tubes E2E');
    await page.getByTestId('compose-create').click();

    await expect(page.getByTestId('challenge-ready')).toBeVisible();
    await expect(page.getByTestId('challenge-title')).toHaveText('Mes tubes E2E');
    await page.getByTestId('challenge-redraw').click();
    await expect(page.getByTestId('challenge-title')).toHaveText('Mes tubes E2E');
  });

  test('un testeur modifie sa playlist à la main : retire un titre, enregistre, et la liste suit', async ({ page, api }) => {
    const playerId = await loginAsPlayer(page, 'testeur-edition@e2e.test', 'TesteurEdition');
    await api.grantPermission(playerId, 'players.tester');
    await page.goto('/playlists/new');
    await page.getByTestId('new-challenge-compose').click();
    await page.getByTestId('compose-query').fill('maison-test');
    await page.getByTestId('compose-search').click();
    await expect(page.getByTestId('compose-hit')).toHaveCount(6);
    for (let i = 0; i < 6; i++) await page.getByTestId('compose-add').first().click();
    await page.getByTestId('compose-title').fill('A modifier E2E');
    await page.getByTestId('compose-create').click();
    await expect(page.getByTestId('challenge-ready')).toBeVisible();

    await page.goto('/playlists/new');
    await page.getByTestId('row-menu').first().click();
    await page.getByTestId('info-edit').click();
    await expect(page.getByTestId('edit-track')).toHaveCount(6);
    await expect(page.getByTestId('edit-save')).toBeDisabled();
    await page.getByTestId('edit-remove').first().click();
    await expect(page.getByTestId('edit-track')).toHaveCount(5);
    await page.getByTestId('edit-title').fill('Modifiée E2E');
    await page.getByTestId('edit-save').click();

    await expect(page).toHaveURL(/\/playlists\/new$/);
    await page.getByTestId('row-menu').first().click();
    await page.getByTestId('info-edit').click();
    await expect(page.getByTestId('edit-track')).toHaveCount(5);
    await expect(page.getByTestId('edit-title')).toHaveValue('Modifiée E2E');
  });

  test('un testeur colle un lien Spotify, la playlist se prépare puis se joue, et un morceau perdu se retrouve par le « i » de « Tes playlists »', async ({ page, api }) => {
    const playerId = await loginAsPlayer(page, 'testeur-spotify@e2e.test', 'TesteurSpotify');
    await api.grantPermission(playerId, 'players.tester');
    // L'image de la playlist vient du serveur d'images de Spotify : le test la remplace par un pixel, rien ne sort du poste.
    await page.route('https://i.scdn.co/**', route => route.fulfill({ contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGNgYAAAAAMAASsJTYQAAAAASUVORK5CYII=', 'base64') }));
    await page.goto('/playlists/new');
    await page.getByTestId('new-challenge-input').fill('https://open.spotify.com/playlist/E2ESPOTIFYPLAYLIST0001');
    await page.getByTestId('new-challenge-submit').click();

    // En préparation en arrière-plan : le champ se vide, puis la playlist prête rejoint « Tes playlists » et son ▶ ouvre le jeu.
    await expect(page.getByTestId('new-challenge-input')).toHaveValue('');
    await expect(page.getByTestId('mine-row')).toHaveCount(1);
    await expect(page.getByTestId('import-row')).toHaveCount(0);
    await page.getByTestId('row-play').click();
    await expect(page).toHaveURL(/\/p\/[A-Z0-9]+$/);
    await expect(page.getByTestId('play-header-count')).toHaveAttribute('data-current', '1');

    // Vingt morceaux sur vingt-six existent chez Deezer : le « i » liste les six autres, à chercher.
    await page.goto('/playlists/new');
    await expect(page.getByTestId('playlist-cover')).toHaveAttribute('src', 'https://i.scdn.co/image/e2e-cover');
    await page.getByTestId('row-menu').click();
    await expect(page.getByTestId('info-body')).toBeVisible();
    await expect(page.getByTestId('unavailable-count')).toContainText('6 titres');
    await expect(page.getByTestId('unavailable-row')).toHaveCount(6);
    await page.getByTestId('lost-find').first().click();
    await expect(page.getByTestId('lost-hit')).toHaveCount(1);
    await page.getByTestId('lost-add').click();

    await expect(page.getByTestId('lost-hit')).toHaveCount(0);
    await expect(page.getByTestId('unavailable-row')).toHaveCount(5);
    await page.getByTestId('info-close').click();
    // Le serveur s'en souvient : rouvert, le « i » ne liste plus que les cinq autres.
    await page.getByTestId('row-menu').click();
    await expect(page.getByTestId('unavailable-row')).toHaveCount(5);
  });

  test('Apple Music : fermé, le lien est refusé ; ouvert par l\'admin, la playlist se prépare puis se joue', async ({ page, api }) => {
    const playerId = await loginAsPlayer(page, 'testeur-apple@e2e.test', 'TesteurApple');
    await api.grantPermission(playerId, 'players.tester');
    await page.route('https://*.mzstatic.com/**', route => route.fulfill({ contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGNgYAAAAAMAASsJTYQAAAAASUVORK5CYII=', 'base64') }));
    const link = 'https://music.apple.com/fr/playlist/route-de-nuit/pl.u-e2eapplemusic0001';
    await page.goto('/playlists/new');
    await page.getByTestId('new-challenge-input').fill(link);
    await page.getByTestId('new-challenge-submit').click();
    await expect(page.getByTestId('new-challenge-error')).toContainText('ne sont pas ouvertes');

    await api.setSetting('Catalogue:AppleMusic:Enabled', true);
    try {
      await page.goto('/playlists/new');
      await expect(page.getByTestId('new-challenge-input')).toHaveAttribute('placeholder', 'Lien Deezer, Spotify ou Apple Music');
      await page.getByTestId('new-challenge-input').fill(link);
      await page.getByTestId('new-challenge-submit').click();

      await expect(page.getByTestId('mine-row')).toHaveCount(1);
      await expect(page.getByTestId('import-row')).toHaveCount(0);
      await expect(page.getByTestId('playlist-cover')).toHaveAttribute('src', 'https://is1-ssl.mzstatic.com/image/thumb/e2e-cover/300x300bb.jpg');
      await page.getByTestId('row-menu').click();
      await expect(page.getByTestId('unavailable-row')).toHaveCount(4);
      await page.getByTestId('info-close').click();
      await page.getByTestId('row-play').click();
      await expect(page).toHaveURL(/\/p\/[A-Z0-9]+$/);
      await expect(page.getByTestId('play-header-count')).toHaveAttribute('data-current', '1');
    } finally {
      await api.setSetting('Catalogue:AppleMusic:Enabled', false);
    }
  });

  test('Spotify qui ne répond pas : le refus se dit, rien n\'est créé', async ({ page, api }) => {
    const playerId = await loginAsPlayer(page, 'testeur-spotify2@e2e.test', 'TesteurSpotifyDeux');
    await api.grantPermission(playerId, 'players.tester');
    await page.goto('/playlists/new');
    await page.getByTestId('new-challenge-input').fill('https://open.spotify.com/playlist/E2ESPOTIFYPLAYLIST0002');
    await page.getByTestId('new-challenge-submit').click();

    await expect(page.getByTestId('new-challenge-error')).toContainText('Spotify ne répond pas');
    await expect(page.getByTestId('new-challenge-input')).toHaveValue('https://open.spotify.com/playlist/E2ESPOTIFYPLAYLIST0002');
    await expect(page.getByTestId('challenge-ready')).toHaveCount(0);
  });

  test('un lien inconnu se dit dans la page', async ({ page }) => {
    await page.goto('/p/ZZZZZZZZ');

    await expect(page.getByTestId('play-not-found')).toBeVisible();
  });

  test('un invité ne peut pas créer de défi : la porte demande un compte', async ({ page }) => {
    await page.goto('/playlists/new');

    await expect(page.getByTestId('new-challenge-guest')).toBeVisible();
    await expect(page.getByTestId('new-challenge-input')).toHaveCount(0);
  });

  test('un créateur défie son groupe, suit le défi dans « Tes playlists », terminé d\'office quand tout le groupe a joué', async ({ page, api }) => {
    await page.clock.install({ time: Date.now() });
    await createChallenge(page, api);
    // Un groupe dont il est membre.
    await page.goto('/ranking/new');
    await page.getByTestId('new-group-name').fill('Les copains');
    await page.getByTestId('new-group-submit').click();
    await expect(page).toHaveURL(/\/ranking\?group=\d+$/);

    // Il joue son défi, puis le propose à son groupe : « Suivre le défi » mène à l'onglet des défis de groupe.
    await page.goto('/playlists/new');
    await page.getByTestId('row-play').click();
    await playTracks(new BlindRoundPage(page), 5);
    await page.getByTestId('play-group-challenge').click();
    await expect(page.getByTestId('play-group-sent')).toBeVisible();
    await page.getByTestId('play-group-follow').click();
    await expect(page).toHaveURL(/\/playlists\/new\?vue=defis$/);
    await expect(page.getByTestId('tab-groups')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('group-row')).toHaveCount(1);

    // Seul membre du groupe et déjà passé par la partie : le défi est terminé d'office (tout le groupe a joué), listé parmi les terminés.
    // La feuille s'ouvre quand même (qui a joué, son score) et n'offre plus d'annulation.
    await expect(page.getByTestId('group-section')).toHaveCount(1);
    await page.getByTestId('group-row-open').click();
    await expect(page.getByTestId('group-sheet-member')).toHaveCount(1);
    await expect(page.getByTestId('group-sheet-cancel')).toHaveCount(0);
  });

  test('un ami voit « Tes défis » sur l\'accueil et dans la cloche, le joue, et la cloche du créateur le dit', async ({ page, api, browser }) => {
    await page.clock.install({ time: Date.now() });
    await createChallenge(page, api);
    await page.goto('/ranking/new');
    await page.getByTestId('new-group-name').fill('Les copains');
    await page.getByTestId('new-group-submit').click();
    await expect(page).toHaveURL(/\/ranking\?group=\d+$/);
    const groups = (await (await page.request.get('/api/social/groups')).json()) as { groups: { inviteCode: string }[] };

    // L'ami rejoint le groupe avant que le défi parte.
    const context = await browser.newContext({ locale: 'fr-FR' });
    const friend = await context.newPage();
    const friendId = await loginAsPlayer(friend, 'ami-defi@e2e.test', 'AmiDefi');
    await api.grantPermission(friendId, 'players.tester');
    await friend.goto(`/ranking/join/${groups.groups[0].inviteCode}`);
    await friend.getByTestId('join-submit').click();
    await expect(friend).toHaveURL(/\/ranking\?group=\d+$/);

    await page.goto('/playlists/new');
    await page.getByTestId('row-play').click();
    await playTracks(new BlindRoundPage(page), 5);
    await page.getByTestId('play-group-challenge').click();
    await expect(page.getByTestId('play-group-sent')).toBeVisible();

    // Personne d'autre n'a joué : une cloche calme chez le créateur, un défi à jouer chez l'ami, à l'écran et dans sa cloche.
    await page.goto('/');
    await expect(page.getByTestId('playlists-tile')).toBeVisible();
    await page.getByTestId('home-bell').click();
    await expect(page.getByTestId('bell-empty')).toBeVisible();
    await expect(page.getByTestId('home-bell-count')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('bell-bubble')).toHaveCount(0);
    await friend.goto('/');
    await expect(friend.getByTestId('home-challenge-title')).toContainText('TesteurPlaylists te défie');
    await expect(friend.getByTestId('home-bell-count')).toHaveText('1');
    await friend.getByTestId('home-bell').click();
    await expect(friend.getByTestId('notification-row')).toContainText('TesteurPlaylists te défie');
    await friend.getByTestId('notification-row').click();
    await friend.getByTestId('play-start').click();
    await playTracks(new BlindRoundPage(friend), 5);
    await friend.goto('/');
    await expect(friend.getByTestId('playlists-tile')).toBeVisible();
    await expect(friend.getByTestId('home-challenges')).toHaveCount(0);
    // Tout le groupe a joué : le défi est terminé, il se relit dans la cloche de l'ami, sans être du neuf.
    await expect(friend.getByTestId('home-bell-count')).toHaveCount(0);
    await friend.getByTestId('home-bell').click();
    await expect(friend.getByTestId('notification-row')).toContainText('TesteurPlaylists t\'a défié');

    await page.reload();
    await expect(page.getByTestId('home-bell-count')).toHaveText('1');
    await page.getByTestId('home-bell').click();
    await expect(page.getByTestId('notification-row')).toContainText('AmiDefi a joué ton défi');
    await page.getByTestId('bell-read-all').click();
    await expect(page.getByTestId('home-bell-count')).toHaveCount(0);
    // Lue, elle reste et mène toujours au détail.
    await page.getByTestId('notification-row').click();
    await expect(page.getByTestId('group-sheet-member')).toHaveCount(2);
    await context.close();
  });
});
