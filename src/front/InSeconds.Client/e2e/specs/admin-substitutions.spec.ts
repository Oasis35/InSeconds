import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures/test';
import { AdminPage } from '../pages/admin.page';

// L'écran « Remplacements » de l'admin : la revue des versions jouables choisies à la place des titres sans extrait. Les lignes sont semées par
// `/api/e2e/seed-substitutions` (aucun écran ne les crée) ; « C'est bon », « Refuser » et « Changer » passent par la vraie API et le faux Deezer.

const row = (page: Page, original: string) => page.getByTestId('substitution').filter({ hasText: original });
const view = (page: Page, name: string) => page.locator(`[data-testid="view-chip"][data-view="${name}"]`);

test.describe('Admin - remplacements', () => {
  test.beforeEach(async ({ page, api }) => {
    await api.reset();
    await api.seedSubstitutions(3);
    const admin = new AdminPage(page);
    await admin.login();
    await admin.clickTab('Remplacés');
    await expect(page.getByTestId('substitution')).toHaveCount(3);
  });

  test('« C\'est bon » sort la ligne de « À relire » et la garde relue', async ({ page }) => {
    await row(page, 'Titre muet 1').getByTestId('confirm-substitution').click();

    await expect(page.getByTestId('substitution')).toHaveCount(2);
    await view(page, 'reviewed').click();
    await expect(row(page, 'Titre muet 1').getByTestId('substitution-reviewed')).toBeVisible();
    await expect(page.getByTestId('substitution')).toHaveCount(1);
  });

  test('« Refuser » demande confirmation, puis la ligne passe dans « Refusés » et se rétablit', async ({ page }) => {
    await row(page, 'Titre muet 2').getByTestId('reject-substitution').click();
    await page.getByTestId('confirm-yes').click();

    await expect(page.getByTestId('substitution')).toHaveCount(2);
    await view(page, 'rejected').click();
    await expect(row(page, 'Titre muet 2').getByTestId('substitution-rejected')).toBeVisible();

    await row(page, 'Titre muet 2').getByTestId('restore-substitution').click();
    await view(page, 'toReview').click();
    await expect(page.getByTestId('substitution')).toHaveCount(3);
  });

  test('« Changer » pose le remplaçant cherché chez Deezer, relu d\'office', async ({ page }) => {
    await row(page, 'Titre muet 3').getByTestId('change-substitution').click();
    await page.getByTestId('change-query').fill('E2E Track 5010');
    await page.getByTestId('change-search').click();
    await page.getByTestId('change-result').filter({ hasText: 'E2E Track 5010' }).getByTestId('change-choose').click();

    await expect(page.getByTestId('change-original')).toHaveCount(0);
    await view(page, 'chosen').click();
    const chosen = row(page, 'Titre muet 3');
    await expect(chosen.getByTestId('substitution-replacement-name')).toHaveText('E2E Artist · E2E Track 5010');
    await expect(chosen.getByTestId('substitution-chosen')).toBeVisible();
  });
});
