import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '../e2e/fixtures/test';
import { waitForServiceWorker } from './service-worker';
import { SITE_DIR } from './site-dir';

// Une mise en prod vue d'un onglet déjà ouvert : le service worker télécharge la nouvelle version, et l'accueil, où rien n'est en
// cours, se recharge de lui-même (`VersionService`).
// La marque est neuve à chaque fois : un second essai part d'un site déjà « déployé » par le premier.
function deployNewVersion(mark: string): void {
  const manifestPath = join(SITE_DIR, 'ngsw.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { timestamp: number; hashTable: Record<string, string> };
  for (const name of ['index.html', 'index.csr.html']) {
    const page = readFileSync(join(SITE_DIR, name), 'utf8').replace(/<html( data-deployed="\d+")?/, `<html data-deployed="${mark}"`);
    writeFileSync(join(SITE_DIR, name), page);
    manifest.hashTable[`/${name}`] = createHash('sha1').update(page).digest('hex');
  }
  manifest.timestamp += 1;
  writeFileSync(manifestPath, JSON.stringify(manifest));
}

test('une nouvelle version déployée est téléchargée puis appliquée sur l\'accueil, sans toucher à rien', async ({ page, api }) => {
  await api.reseed();
  await page.goto('/');
  await waitForServiceWorker(page);
  // Comme un joueur qui revient : la page affichée vient du service worker, donc d'une version qu'il connaît.
  await page.reload();
  await waitForServiceWorker(page);
  const mark = String(Date.now());
  await expect(page.locator(`html[data-deployed="${mark}"]`)).toHaveCount(0);

  deployNewVersion(mark);
  // Ce que fait le retour de l'onglet au premier plan : l'application vérifie s'il existe une version.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

  await expect(page.locator(`html[data-deployed="${mark}"]`)).toHaveCount(1, { timeout: 60_000 });
  // Appliquée sans le bandeau de secours.
  await expect(page.getByTestId('update-prompt')).toHaveCount(0);
});
