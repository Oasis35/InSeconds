import { test, expect } from '../fixtures/test';
import { AdminPage } from '../pages/admin.page';

test.describe('Admin - Réglages', () => {
  test.beforeEach(async ({ api }) => {
    await api.reseed();
  });

  async function openSettings(page: import('@playwright/test').Page): Promise<void> {
    const admin = new AdminPage(page);
    await admin.goto();
    await admin.login();
    await admin.tab('Réglages').click();
    await expect(page.getByTestId('hot-settings')).toBeVisible();
    await page.getByTestId('domain-game').click();
  }

  test('un réglage du jeu se modifie depuis Réglages, après confirmation, et persiste', async ({ page }) => {
    await openSettings(page);

    const line = page.locator('[data-testid="hot-setting"][data-setting="Daily:StreakFreezeMax"]');
    const change = async (value: string) => {
      await line.getByTestId('setting-input').fill(value);
      await line.getByTestId('setting-save').click();
      await page.getByTestId('confirm-yes').click();
      await expect(line.getByTestId('setting-saved')).toBeVisible();
    };

    // Hors bornes : le bouton reste grisé, rien n'est envoyé.
    await line.getByTestId('setting-input').fill('99');
    await expect(line.getByTestId('setting-save')).toBeDisabled();

    // Les réglages survivent à `reset` et les autres specs comptent sur le défaut : il est remis quoi qu'il arrive.
    try {
      await change('3');
      await page.reload();
      await page.getByTestId('domain-game').click();
      await expect(line.getByTestId('setting-input')).toHaveValue('3');
      await expect(line.getByTestId('setting-modified-dot')).toBeVisible();
    } finally {
      await page.request.put('/api/admin/settings/Daily:StreakFreezeMax', { data: { value: 2 } });
    }
  });

  test('une liste de seuils se modifie en entier', async ({ page }) => {
    await openSettings(page);

    const line = page.locator('[data-testid="hot-setting"][data-setting="Daily:HintUnlockDurationsSeconds"]');
    try {
      await line.getByTestId('setting-input').nth(3).fill('15');
      await line.getByTestId('setting-save').click();
      await page.getByTestId('confirm-yes').click();
      await expect(line.getByTestId('setting-saved')).toBeVisible();
      await page.reload();
      await page.getByTestId('domain-game').click();
      await expect(line.getByTestId('setting-input').nth(3)).toHaveValue('15');
    } finally {
      await page.request.put('/api/admin/settings/Daily:HintUnlockDurationsSeconds', { data: { value: [1, 3, 5, 10] } });
    }
  });

  test('la recherche trie les réglages et dit quand rien ne correspond', async ({ page }) => {
    await openSettings(page);

    await page.getByTestId('settings-search').fill('retryscore');
    await expect(page.getByTestId('hot-setting')).toHaveCount(1);
    await page.getByTestId('settings-search').fill('zzz');
    await expect(page.getByTestId('settings-empty')).toBeVisible();
  });
});
