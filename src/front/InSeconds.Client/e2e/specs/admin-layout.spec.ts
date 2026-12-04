import { test, expect } from '../fixtures/test';
import { AdminPage } from '../pages/admin.page';

// Mise en page de l'admin avec le bandeau « DEV » du staging (drapeau `__envBanner`) : une page courte ne défile jamais, une page longue
// défile et son fond couvre tout (le bandeau fait 2 rem dans le flux, les pages la retranchent de 100dvh par `--env-banner-h`).
// Sources n'en est plus une : regroupée par source (deux intitulés) avec cinq tuiles, elle dépasse un téléphone (la page longue la couvre).
const SHORT_PAGES = ['themes', 'a-valider', 'groupes', 'joueurs'];
const SIZES = [{ name: 'PC', width: 1280, height: 800 }, { name: 'téléphone', width: 375, height: 812 }];

test.describe('Admin - mise en page sous le bandeau DEV', () => {
  test.beforeEach(async ({ page, api }) => {
    await api.reseed();
    await page.addInitScript(() => { (window as { __envBanner?: boolean }).__envBanner = true; });
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await expect(page.getByTestId('env-banner')).toBeVisible();
  });

  for (const size of SIZES) {
    test(`${size.name} : une page courte ne défile pas, bandeau compris`, async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      const measured: Record<string, number> = {};
      for (const path of SHORT_PAGES) {
        await page.goto(`/admin/${path}`);
        await expect.poll(() => overflow(page), { message: `/admin/${path}` }).toBeGreaterThanOrEqual(0);
        measured[path] = await overflow(page);
      }
      expect(measured).toEqual(Object.fromEntries(SHORT_PAGES.map(path => [path, 0])));
      await expect(page.getByTestId('env-banner')).toBeVisible();
    });
  }

  test('PC : une page longue défile et le fond de la coque va jusqu\'en bas', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/admin/catalogue');
    await expect.poll(() => overflow(page)).toBeGreaterThan(0);
    const gap = await page.evaluate(() => {
      const main = document.querySelector('main.da-bg')!.getBoundingClientRect();
      return document.documentElement.scrollHeight - (main.bottom + window.scrollY);
    });
    expect(Math.abs(gap)).toBeLessThanOrEqual(1);
  });

  test('PC : le rail se colle sous le bandeau et tient dans la fenêtre', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/admin/themes');
    const banner = (await page.getByTestId('env-banner').boundingBox())!;
    const aside = (await page.getByTestId('admin-aside').boundingBox())!;
    expect(aside.y).toBeGreaterThanOrEqual(banner.y + banner.height - 1);
    expect(aside.y + aside.height).toBeLessThanOrEqual(800 + 1);
  });
});

/**
 * Pixels de défilement du document : 0 = pas d'ascenseur. Tant que la coque n'a pas atteint sa hauteur minimale (page lazy pas encore
 * rendue : le bandeau seul tient dans la fenêtre), on rend -1 : une mesure trop tôt ne peut pas faire croire que tout va bien.
 */
function overflow(page: import('@playwright/test').Page): Promise<number> {
  return page.evaluate(() => {
    const main = document.querySelector('main.da-bg')?.getBoundingClientRect();
    const banner = document.querySelector('[data-testid="env-banner"]')?.getBoundingClientRect();
    if (!main || !banner || main.height + banner.height < window.innerHeight - 1) return -1;
    return document.documentElement.scrollHeight - window.innerHeight;
  });
}
