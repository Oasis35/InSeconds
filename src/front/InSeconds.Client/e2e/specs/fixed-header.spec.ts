import { test, expect } from '../fixtures/test';

/** Le fond et l'en-tête ne défilent pas : seul le contenu bouge, et il s'efface sous l'en-tête. */
test.describe('Fond et en-tête fixes', () => {
  test.use({ viewport: { width: 360, height: 420 } });

  test.beforeEach(async ({ api }) => {
    await api.reset();
  });

  for (const path of ['/', '/how-it-works', '/history/daily/latest']) {
    test(`${path} : le logo et le fond restent en place au défilement`, { tag: '@webkit' }, async ({ page }) => {
      await page.goto(path);
      const brand = page.locator('app-brand');
      await expect(brand).toBeVisible();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeGreaterThan(100);
      const before = await brand.boundingBox();

      await page.evaluate(() => window.scrollTo(0, 100));

      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(100);
      expect(await brand.boundingBox()).toEqual(before);
      const tops = await page.evaluate(() => [...document.querySelectorAll('.da-decor')].map(decor => decor.getBoundingClientRect().top));
      expect(tops).toEqual([0, 0]);
      // Au milieu de l'en-tête, c'est lui qui est devant, pas le contenu qui passe dessous.
      const inBrand = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('app-brand') !== null, { x: before!.x + 20, y: before!.y + before!.height / 2 });
      expect(inBrand).toBe(true);
    });
  }

  test('une page de texte sans en-tête garde aussi son fond en place', { tag: '@webkit' }, async ({ page }) => {
    await page.goto('/legal');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    await page.evaluate(() => window.scrollTo(0, 300));

    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(300);
    expect(await page.evaluate(() => document.querySelector('.da-decor')!.getBoundingClientRect().top)).toBe(0);
  });
});
