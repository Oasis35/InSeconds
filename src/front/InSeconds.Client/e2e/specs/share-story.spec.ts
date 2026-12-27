import { readFile } from 'node:fs/promises';
import { Page } from '@playwright/test';
import { test, expect } from '../fixtures/test';
import { GamePage } from '../pages/game.page';
import { BlindRoundPage } from '../pages/blind-round.page';

/** Un téléphone qui partage des fichiers ; comme Safari, le faux menu refuse un appel hors d'un geste du joueur. */
async function simulatePhoneFileShare(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const shared: { name: string; type: string; size: number }[] = [];
    (window as unknown as { __files: typeof shared }).__files = shared;
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
    Object.defineProperty(navigator, 'share', {
      value: (data: ShareData) => {
        if (!navigator.userActivation.isActive) return Promise.reject(new DOMException('Hors d un geste', 'NotAllowedError'));
        for (const file of data.files ?? []) shared.push({ name: file.name, type: file.type, size: file.size });
        return Promise.resolve();
      },
      configurable: true,
    });
    const realMatchMedia = window.matchMedia.bind(window);
    window.matchMedia = (query: string) =>
      query === '(pointer: coarse)' ? ({ ...realMatchMedia(query), matches: true, media: query } as MediaQueryList) : realMatchMedia(query);
  });
}

test.describe('Partager en story', () => {
  test.beforeEach(async ({ api }) => {
    await api.reset();
  });

  async function finishGame(page: Page): Promise<void> {
    const game = new GamePage(page);
    await game.startWithFakeClock();
    await game.finishGame(new BlindRoundPage(page), 5);
  }

  test("envoie l'image choisie au menu du téléphone et copie le lien", async ({ page }) => {
    await simulatePhoneFileShare(page);
    await finishGame(page);

    await page.getByTestId('share-story').click();
    await page.getByTestId('story-seconds').click();
    await page.getByTestId('story-send').click();

    await expect(page.getByTestId('story-send')).toBeHidden();
    const files = await page.evaluate(() => (window as unknown as { __files: { name: string; type: string; size: number }[] }).__files);
    expect(files).toHaveLength(1);
    expect(files[0].name).toMatch(/^inseconds-\d{4}-\d{2}-\d{2}-seconds\.png$/);
    expect(files[0].type).toBe('image/png');
    expect(files[0].size).toBeGreaterThan(10_000);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('utm_source=story');
  });

  test("sans partage de fichiers, enregistre l'image de 1080 × 1920", async ({ page }) => {
    await finishGame(page);

    await page.getByTestId('share-story').click();
    const download = page.waitForEvent('download');
    await page.getByTestId('story-send').click();

    const file = await (await download).path();
    const png = await readFile(file);
    // Largeur et hauteur, dans l'en-tête du PNG.
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1920]);
    await expect(page.getByTestId('story-status')).toContainText('Image enregistrée');
  });
});
