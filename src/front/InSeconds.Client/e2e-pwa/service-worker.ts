import { Page } from '@playwright/test';

/** Attend le service worker aux commandes de la page : l'application l'enregistre une fois stable, et il prend la main en s'activant. */
export async function waitForServiceWorker(page: Page): Promise<void> {
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, { timeout: 60_000 });
}
