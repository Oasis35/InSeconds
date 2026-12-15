import { test, expect } from '../fixtures/test';
import { AdminPage } from '../pages/admin.page';
import type { ApiTestClient } from '../fixtures/api-client';
import type { Page } from '@playwright/test';

// Les clips YouTube du sas « À valider » et leur groupe de Sources. Le faux YouTube de l'hôte de test (`FakeYouTubeHandler`) répond à la recherche d'un morceau « E2E Track N » du faux
// Deezer selon N : de 6 100 000 à 6 199 999 deux vidéos que le choix ne départage pas (ambigu), de 6 200 000 à 6 299 999 aucune (introuvable), sinon une seule vidéo reconnue (trouvé) ;
// ses vidéos ont un titre « E2E Artist E2E Track N » et un identifiant propre au morceau. Les interrupteurs de YouTube ne s'écrivent par aucun écran : `api.setYoutube`
// les ouvre et la spec les referme. La clé factice est celle de l'hôte de test (impossible à retirer en cours d'exécution : le cas « sans clé » passe par une réponse de Sources truquée).
// Le faux YouTube ne joue rien : le lecteur de la popup n'est vérifié que par son élément (l'iframe, son adresse, sa taille), pas par la lecture.

const FOUND = 6000001;
const AMBIGUOUS = 6100001;
const MISSING = 6200001;
const TITLE = (id: number) => `E2E Track ${id}`;
// Les vues du faux YouTube (1 000 000), en entier, quel que soit le séparateur de milliers de la langue.
const FULL_VIEWS = /^1\D000\D000$/;

const PHONE = { name: 'téléphone', width: 375, height: 812 } as const;
const DESKTOP = { name: 'bureau', width: 1280, height: 720 } as const;

const rows = (page: Page) => page.getByTestId('candidate');
const rowOf = (page: Page, id: number) => rows(page).filter({ hasText: TITLE(id) });

/**
 * Le sas avec des candidats lus, puis leur clip cherché par le bouton de Sources (la route qu'il appelle) : YouTube ouvert, rien d'automatique. La page est rechargée pour lire les clips.
 */
async function openSasWithClips(page: Page, api: ApiTestClient, size: { width: number; height: number }, ids: readonly number[]): Promise<void> {
  await api.setYoutube(true);
  await api.seedCandidates(ids.map(deezerTrackId => ({ deezerTrackId })));
  const admin = new AdminPage(page);
  await admin.goto();
  await admin.login();
  await page.setViewportSize({ width: size.width, height: size.height });
  // Adresse directe : le premier chargement d'une page paresseuse sur un serveur de développement froid peut recharger la page en route.
  await page.goto('/admin/a-valider');
  await expect(page.getByTestId('candidates-view-todo')).toBeVisible({ timeout: 30_000 });
  // Les morceaux sont lus en arrière-plan : leur titre est là quand la recherche d'un clip peut partir.
  for (const id of ids) await expect(rowOf(page, id)).toBeVisible({ timeout: 30_000 });

  const found = await page.request.post('/api/admin/catalogue/youtube/find-clips');
  expect(found.ok()).toBe(true);
  // La route ne fait que mettre le passage en file : on attend que chaque candidat ait son clip noté avant de recharger.
  await expect.poll(async () => {
    const items = (await (await page.request.get('/api/admin/catalogue/candidates')).json()) as { deezerTrackId: number; youtubeState?: string | null }[];
    return ids.every(id => items.some(item => item.deezerTrackId === id && item.youtubeState != null));
  }, { timeout: 30_000 }).toBe(true);
  await page.reload();
  await expect(rows(page)).toHaveCount(ids.length, { timeout: 30_000 });
}

/** Dès 1024 px (`lg`) la pastille est dans la bande de la ligne (testid sans suffixe) ; dessous, sur une seconde rangée (suffixe `-row`). */
const suffixAt = (width: number) => (width >= 1024 ? '' : '-row');

/** Le panneau déplié d'une ligne, par la pastille : la bande dès `lg`, la seconde rangée dessous. */
async function openPanel(page: Page, id: number) {
  const row = rowOf(page, id);
  const toggle = suffixAt(page.viewportSize()!.width) === '' ? 'candidate-indicators' : 'candidate-youtube-row';
  await row.getByTestId(toggle).click();
  const panel = row.getByTestId('candidate-youtube-panel');
  await expect(panel).toBeVisible();
  return panel;
}

async function noHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe('Admin - clips YouTube du sas', () => {
  test.beforeEach(async ({ api, page }) => {
    await api.reseed();
    // Le faux YouTube ne joue rien, et le test ne dépend jamais du réseau : l'iframe de la popup reçoit une page vide.
    await page.route('https://www.youtube-nocookie.com/**', route => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>faux lecteur</title>' }));
  });

  test.afterEach(async ({ api }) => {
    await api.setYoutube(false);
  });

  for (const size of [PHONE, DESKTOP]) {
    test.describe(size.name, () => {
      test('la pastille dit trouvé, plusieurs vidéos ou introuvable, et le panneau en entier', async ({ page, api }) => {
        test.slow();
        await openSasWithClips(page, api, size, [FOUND, AMBIGUOUS, MISSING]);

        // Trouvé : le logo, les vues en entier ; la pastille est dans la bande dès 1024 px, sur la seconde rangée dessous.
        const sfx = suffixAt(size.width);
        const foundRow = rowOf(page, FOUND);
        await expect(foundRow.getByTestId(`candidate-data-youtube${sfx}`)).toHaveAttribute('data-state', 'found');
        await expect(foundRow.getByTestId(`candidate-youtube-views${sfx}`)).toHaveText(FULL_VIEWS);
        // Plusieurs vidéos : un repère ambre, mais une vidéo provisoire est tout de même lue.
        await expect(rowOf(page, AMBIGUOUS).getByTestId(`candidate-youtube-ambiguous${sfx}`)).toHaveAttribute('data-state', 'ambiguous');
        // Introuvable : gris, sans vue.
        await expect(rowOf(page, MISSING).getByTestId(`candidate-youtube-missing${sfx}`)).toHaveAttribute('data-state', 'missing');
        await expect(rowOf(page, MISSING).getByTestId(`candidate-youtube-views${sfx}`)).toHaveCount(0);
        await noHorizontalOverflow(page);

        // Trouvé : la vidéo, ses vues en entier, « Voir la vidéo » et « Changer la vidéo », « Retirer la vidéo ».
        const found = await openPanel(page, FOUND);
        await expect(found).toHaveAttribute('data-variant', 'found');
        await expect(found.getByTestId('candidate-youtube-title')).toHaveText(`E2E Artist ${TITLE(FOUND)}`);
        await expect(found.getByTestId('candidate-youtube-views')).toHaveText(FULL_VIEWS);
        await expect(found.getByTestId('candidate-youtube-read-at')).toBeVisible();
        await expect(found.getByTestId('candidate-youtube-watch')).toBeEnabled();
        await expect(found.getByTestId('candidate-youtube-change')).toBeVisible();
        await expect(found.getByTestId('candidate-youtube-remove')).toBeVisible();
        await expect(found.getByTestId('candidate-youtube-open')).toHaveAttribute('href', /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/);
        await expect(found.getByTestId('candidate-youtube-search')).toHaveAttribute('href', /^https:\/\/www\.youtube\.com\/results\?search_query=/);

        // Plusieurs vidéos : la phrase, la vidéo provisoire, et aucun bouton pour la valider (on colle un lien).
        const ambiguous = await openPanel(page, AMBIGUOUS);
        await expect(ambiguous).toHaveAttribute('data-variant', 'ambiguous');
        await expect(ambiguous.getByTestId('candidate-youtube-sentence')).toBeVisible();
        await expect(ambiguous.getByTestId('candidate-youtube-title')).toBeVisible();
        await expect(ambiguous.getByTestId('candidate-youtube-change')).toBeVisible();
        await expect(ambiguous.getByTestId('candidate-youtube-confirm')).toHaveCount(0);

        // Introuvable : la phrase, « Changer » et « Chercher », ni « Voir » ni « Retirer ».
        const missing = await openPanel(page, MISSING);
        await expect(missing).toHaveAttribute('data-variant', 'missing');
        await expect(missing.getByTestId('candidate-youtube-sentence')).toBeVisible();
        await expect(missing.getByTestId('candidate-youtube-change')).toBeVisible();
        await expect(missing.getByTestId('candidate-youtube-search')).toBeVisible();
        await expect(missing.getByTestId('candidate-youtube-watch')).toHaveCount(0);
        await expect(missing.getByTestId('candidate-youtube-remove')).toHaveCount(0);
        await noHorizontalOverflow(page);
      });

      test('« Changer la vidéo » : le lien collé montre son aperçu, « C\'est le bon » remplace la vidéo, « Retirer » la retire puis on recolle un lien', async ({ page, api }) => {
        test.slow();
        await openSasWithClips(page, api, size, [MISSING]);
        const panel = await openPanel(page, MISSING);

        await panel.getByTestId('candidate-youtube-change').click();
        await expect(panel.getByTestId('candidate-youtube-field')).toBeFocused();
        await expect(panel.getByTestId('candidate-youtube-verify')).toBeDisabled();
        await panel.getByTestId('candidate-youtube-field').fill('https://youtu.be/abcdefghijk');
        await panel.getByTestId('candidate-youtube-verify').click();

        // L'aperçu d'abord : rien n'est enregistré tant qu'on n'a pas confirmé.
        await expect(panel.getByTestId('candidate-youtube-preview-title')).toHaveText('E2E Clip abcdefghijk');
        await expect(panel.getByTestId('candidate-youtube-preview-views')).toHaveText(FULL_VIEWS);
        await expect(panel).toHaveAttribute('data-variant', 'missing');

        await panel.getByTestId('candidate-youtube-confirm').click();
        await expect(panel.getByTestId('candidate-youtube-title')).toHaveText('E2E Clip abcdefghijk');
        await expect(panel).toHaveAttribute('data-variant', 'found');
        await expect(panel.getByTestId('candidate-youtube-open')).toHaveAttribute('href', 'https://www.youtube.com/watch?v=abcdefghijk');

        // Le choix de l'admin tient après rechargement.
        await page.reload();
        await expect(rowOf(page, MISSING).getByTestId(`candidate-data-youtube${suffixAt(page.viewportSize()!.width)}`)).toHaveAttribute('data-state', 'found');

        // Retirer : la pastille disparaît, mais le bloc reste (variante « aucune vidéo ») : le lien se recolle.
        const again = await openPanel(page, MISSING);
        await again.getByTestId('candidate-youtube-remove').click();
        await expect(rowOf(page, MISSING).getByTestId('candidate-youtube-row')).toHaveCount(0);
        await expect(again).toHaveAttribute('data-variant', 'none');
        await expect(again.getByTestId('candidate-youtube-remove')).toHaveCount(0);
        await expect(again.getByTestId('candidate-youtube-change')).toBeFocused();

        await again.getByTestId('candidate-youtube-change').click();
        await again.getByTestId('candidate-youtube-field').fill('https://youtu.be/zyxwvutsrqp');
        await again.getByTestId('candidate-youtube-verify').click();
        await expect(again.getByTestId('candidate-youtube-preview-title')).toHaveText('E2E Clip zyxwvutsrqp');
        await again.getByTestId('candidate-youtube-confirm').click();
        await expect(again).toHaveAttribute('data-variant', 'found');
        await expect(again.getByTestId('candidate-youtube-title')).toHaveText('E2E Clip zyxwvutsrqp');
      });

      test('un lien qui n\'est pas une vidéo est refusé en une phrase, sans rien enregistrer', async ({ page, api }) => {
        test.slow();
        await openSasWithClips(page, api, size, [MISSING]);
        const panel = await openPanel(page, MISSING);

        await panel.getByTestId('candidate-youtube-change').click();
        await panel.getByTestId('candidate-youtube-field').fill('pas un lien');
        await panel.getByTestId('candidate-youtube-verify').click();

        await expect(panel.getByTestId('candidate-youtube-error')).toBeVisible();
        await expect(panel.getByTestId('candidate-youtube-preview')).toHaveCount(0);
        await expect(panel).toHaveAttribute('data-variant', 'missing');
      });

      test('« Voir la vidéo » ouvre la popup : lecteur nocookie créé à l\'ouverture seulement, extrait Deezer coupé, lecteur détruit à la fermeture', async ({ page, api }) => {
        test.slow();
        await openSasWithClips(page, api, size, [FOUND]);
        const row = rowOf(page, FOUND);
        const panel = await openPanel(page, FOUND);
        const videoId = new URL((await panel.getByTestId('candidate-youtube-open').getAttribute('href')) ?? '').searchParams.get('v');
        expect(videoId).toMatch(/^[\w-]{11}$/);

        // Rien de YouTube n'est chargé avant le clic : aucun lecteur dans la page.
        await expect(page.getByTestId('video-dialog-player')).toHaveCount(0);
        await expect(page.locator('iframe')).toHaveCount(0);

        // L'extrait Deezer joue, la ligne est marquée.
        await row.getByTestId('candidate-listen').click();
        await expect(row).toHaveAttribute('data-active', 'true');

        await panel.getByTestId('candidate-youtube-watch').click();
        const dialog = page.getByRole('dialog');
        await expect(dialog).toBeVisible();
        await expect(dialog.getByTestId('video-dialog-title')).toHaveText(`E2E Artist ${TITLE(FOUND)}`);
        await expect(dialog.getByTestId('video-dialog-views')).toHaveText(FULL_VIEWS);
        await expect(dialog.getByTestId('video-dialog-note')).toBeVisible();
        await expect(dialog.getByTestId('video-dialog-open')).toHaveAttribute('href', `https://www.youtube.com/watch?v=${videoId}`);

        // Le lecteur : origine nocookie, l'identifiant de 11 caractères, aucune lecture automatique, le Referer gardé.
        const player = dialog.getByTestId('video-dialog-player');
        await expect(player).toHaveCount(1);
        const src = (await player.getAttribute('src')) ?? '';
        expect(src.startsWith(`https://www.youtube-nocookie.com/embed/${videoId}`)).toBe(true);
        expect(new URL(src).searchParams.get('autoplay')).toBe('0');
        await expect(player).toHaveAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
        await expect(player).toHaveAttribute('allowfullscreen', '');
        // Au moins 200 x 200 px, à l'écran.
        const box = await player.boundingBox();
        expect(box?.width ?? 0).toBeGreaterThanOrEqual(200);
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(200);
        const viewport = page.viewportSize()!;
        expect((box?.x ?? -1) + (box?.width ?? 0)).toBeLessThanOrEqual(viewport.width);
        // Ouvrir la popup coupe l'extrait de Deezer.
        await expect(row).not.toHaveAttribute('data-active', 'true');

        // Fermer par la croix détruit l'iframe : aucune lecture en arrière-plan.
        await dialog.getByTestId('video-dialog-close').click();
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await expect(page.locator('iframe')).toHaveCount(0);

        // Échap ferme aussi, et chaque ouverture refait un lecteur.
        await panel.getByTestId('candidate-youtube-watch').click();
        await expect(page.getByTestId('video-dialog-player')).toHaveCount(1);
        await page.keyboard.press('Escape');
        await expect(page.locator('iframe')).toHaveCount(0);
      });
    });
  }

  test('bureau large (1600 px) : la pastille prend son emplacement fixe dans la bande, sans seconde rangée', async ({ page, api }) => {
    test.slow();
    await openSasWithClips(page, api, { width: 1600, height: 900 }, [FOUND, MISSING]);

    const row = rowOf(page, FOUND);
    await expect(row.getByTestId('candidate-data-youtube')).toHaveAttribute('data-state', 'found');
    await expect(row.getByTestId('candidate-youtube-views')).toHaveText(FULL_VIEWS);
    await expect(row.getByTestId('candidate-youtube-row')).toBeHidden();
    await expect(rowOf(page, MISSING).getByTestId('candidate-youtube-missing')).toBeVisible();
    // La bande ouvre le panneau, comme la seconde rangée plus bas.
    await row.getByTestId('candidate-indicators').click();
    await expect(row.getByTestId('candidate-youtube-panel')).toBeVisible();
  });

  test('YouTube fermé : aucune pastille, aucun bloc, aucune seconde rangée, et la ligne reste utilisable', async ({ page, api }) => {
    test.slow();
    // Les clips sont cherchés ouverts, puis YouTube se ferme : le sas ne doit plus rien en montrer (la fonction est cachée, pas seulement vide).
    await openSasWithClips(page, api, DESKTOP, [FOUND, MISSING]);
    await expect(rowOf(page, FOUND).getByTestId(`candidate-data-youtube${suffixAt(page.viewportSize()!.width)}`)).toBeVisible();
    await api.setYoutube(false);

    await page.reload();
    await expect(rows(page)).toHaveCount(2, { timeout: 30_000 });
    // Un repère qui existe ailleurs dans le parcours : la bande de la ligne se déplie encore.
    await expect(rowOf(page, FOUND).getByTestId('candidate-indicators')).toBeVisible();
    await expect(page.getByTestId('candidate-youtube-row')).toHaveCount(0);
    await expect(page.locator('[data-testid^="candidate-data-youtube"], [data-testid^="candidate-youtube-"]')).toHaveCount(0);
    await rowOf(page, FOUND).getByTestId('candidate-indicators').click();
    await expect(rowOf(page, FOUND).getByTestId('candidate-details')).toBeVisible();
    await expect(rowOf(page, FOUND).getByTestId('candidate-youtube-panel')).toHaveCount(0);
  });

  test.describe('Sources', () => {
    test('le groupe YouTube : son logo, les interrupteurs qui se basculent par un clic, « Chercher les clips maintenant » et son compte rendu', async ({ page, api }) => {
      test.slow();
      await api.setYoutube(true);
      await api.seedCandidates([{ deezerTrackId: FOUND }, { deezerTrackId: AMBIGUOUS }]);
      const admin = new AdminPage(page);
      await admin.goto();
      await admin.login();
      await page.goto('/admin/a-valider');
      // Les candidats sont lus avant le passage : sans titre, ils ne sont pas des cibles.
      await expect(rowOf(page, FOUND)).toBeVisible({ timeout: 30_000 });
      await expect(rowOf(page, AMBIGUOUS)).toBeVisible({ timeout: 30_000 });

      await admin.tab('Sources').click();
      await expect(page).toHaveURL(/\/admin\/sources$/);
      const group = page.getByTestId('sources-group-youtube');
      await expect(group.getByTestId('sources-group-youtube-title').getByRole('img', { name: 'YouTube' })).toBeVisible();
      await expect(group.getByTestId('clips-key')).toHaveCount(0);
      await expect(group.getByTestId('clips-enabled')).toBeVisible();
      await expect(group.getByTestId('clips-find-enabled')).toBeVisible();
      // Les deux interrupteurs se basculent d'un clic (réglages relus à chaud).
      await expect(group.locator('[role="switch"]')).toHaveCount(2);
      const find = group.getByTestId('clips-find-enabled');
      const wasOpen = (await find.getAttribute('aria-checked')) === 'true';
      await find.click();
      await expect(find).toHaveAttribute('aria-checked', String(!wasOpen));
      await page.reload();
      await expect(group.getByTestId('clips-find-enabled')).toHaveAttribute('aria-checked', String(!wasOpen));
      await group.getByTestId('clips-find-enabled').click();
      await expect(group.getByTestId('clips-find-enabled')).toHaveAttribute('aria-checked', String(wasOpen));
      await expect(group.getByTestId('clips-searches')).toHaveText('0');
      await expect(group.getByTestId('clips-pending')).toHaveText('2');
      await expect(group.getByTestId('clips-found')).toHaveCount(0);

      await group.getByTestId('clips-find').click();
      await expect(group.getByTestId('clips-found')).toBeVisible();
      await expect(group.getByTestId('clips-found')).toContainText('2');
      // Le passage tourne en arrière-plan (un message) : le compteur du jour et les candidats en attente se lisent après qu'il a fini, en rechargeant l'écran.
      await expect.poll(async () => {
        await page.reload();
        return group.getByTestId('clips-searches').textContent();
      }, { timeout: 30_000 }).toBe('2');
      // Deux clips notés : plus aucun candidat en attente, la ligne disparaît.
      await expect(group.getByTestId('clips-pending')).toHaveCount(0);
      await expect(group.getByTestId('clips-error')).toHaveCount(0);
    });

    test('interrupteur général fermé : le groupe le dit, le bouton est grisé', async ({ page }) => {
      const admin = new AdminPage(page);
      await admin.goto();
      await admin.login();
      await page.goto('/admin/sources');

      const group = page.getByTestId('sources-group-youtube');
      await expect(group.getByTestId('clips-key')).toHaveCount(0);
      await expect(group.getByTestId('clips-off-help')).toBeVisible();
      await expect(group.getByTestId('clips-find')).toBeDisabled();
      await expect(group.getByTestId('clips-found')).toHaveCount(0);
    });

    test('sans clé : le groupe garde sa phrase seule, sans bouton ni compte rendu, et le sas ne montre rien de YouTube', async ({ page, api }) => {
      // L'hôte de test a toujours sa clé factice : la réponse de Sources est celle d'une API sans clé (le contrat : `youtube.configured` faux).
      await page.route('**/api/admin/catalogue/sources', async route => {
        const response = await route.fetch();
        const body = (await response.json()) as { youtube: Record<string, unknown> };
        body.youtube = { ...body.youtube, configured: false, enabled: false, findClipsEnabled: false, searchesToday: 0, pendingCount: 0 };
        await route.fulfill({ response, json: body });
      });
      await api.seedCandidates([{ deezerTrackId: FOUND }]);
      const admin = new AdminPage(page);
      await admin.goto();
      await admin.login();
      await page.goto('/admin/sources');

      const group = page.getByTestId('sources-group-youtube');
      await expect(group.getByTestId('source-logo-youtube')).toBeVisible();
      await expect(group.getByTestId('clips-no-key-help')).toBeVisible();
      await expect(group.getByTestId('clips-key')).toHaveCount(0);
      await expect(group.getByTestId('clips-find')).toHaveCount(0);
      await expect(group.getByTestId('clips-enabled')).toHaveCount(0);
      await expect(group.getByTestId('clips-found')).toHaveCount(0);

      // Le sas : YouTube est fermé (interrupteur), donc le contrat des vidéos dit « non configuré » comme sans clé ; la ligne existe, sans rien de YouTube.
      await page.goto('/admin/a-valider');
      await expect(rowOf(page, FOUND)).toBeVisible({ timeout: 30_000 });
      await expect(page.locator('[data-testid^="candidate-data-youtube"], [data-testid^="candidate-youtube-"]')).toHaveCount(0);
    });
  });
});
