// Ouvre le site après une mise en prod, dans Chromium et WebKit (job CI « Prod : ouverture du site ») : l'accueil, « Comment ça marche » et les mentions
// légales. Aucune partie n'est lancée et aucun invité n'est créé : ces pages ne font que lire.
//
//   node scripts/prod-smoke.mjs https://inseconds.cc
//
// Échoue si une page ne répond pas ou reste vide, sur une erreur JavaScript, sur un fichier du site en échec (404 compris), sur un appel à l'API en échec
// (réseau ou 5xx, l'accueil devant en faire au moins un) ou sur une ressource bloquée par la CSP. Une violation d'une CSP en observation (report-only)
// n'est qu'un avertissement : rien n'est bloqué.
// Les erreurs que l'application attrape elle-même ne remontent pas à Playwright : elles sont lues dans ses envois à `/api/client-errors`, auxquels le
// script répond à la place de l'API (rien du runner n'entre dans les journaux de prod).
// SMOKE_BROWSERS=chromium limite les navigateurs ; SMOKE_CHROMIUM_PATH désigne un Chromium déjà installé.
import { chromium, webkit, devices } from '@playwright/test';

const PAGES = [
  { path: '/', needsApi: true },
  { path: '/how-it-works', needsApi: false },
  { path: '/legal', needsApi: false },
];
const ENGINES = {
  chromium: { type: chromium, device: devices['Desktop Chrome'], launch: { executablePath: process.env.SMOKE_CHROMIUM_PATH || undefined } },
  webkit: { type: webkit, device: devices['iPhone 13'], launch: {} },
};
const SETTLE_MS = 5000;

const base = process.argv[2];
if (!base) {
  console.error('Usage : node scripts/prod-smoke.mjs <adresse du site>');
  process.exit(64);
}

async function visit(browser, device, path, needsApi) {
  const context = await browser.newContext({ ...device, serviceWorkers: 'block' });
  const page = await context.newPage();
  const problems = [];
  const warnings = [];
  let apiAnswers = 0;
  const isApi = (url) => new URL(url).pathname.startsWith('/api/');

  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      console.log(`CSP ${event.disposition} ${event.violatedDirective} ${event.blockedURI}`);
    });
  });
  page.on('console', (message) => {
    const match = /^CSP (enforce|report) (.*)$/.exec(message.text());
    if (match) (match[1] === 'enforce' ? problems : warnings).push(`CSP ${match[1]} : ${match[2]}`);
  });
  const origin = new URL(base).origin;

  await context.route('**/api/client-errors', async (route) => {
    const report = route.request().postDataJSON();
    if (report) {
      const text = `${report.source} : ${report.message}`;
      // Les diagnostics de largeur ou de zoom (ViewportReporter) passent par la même route : ils n'arrêtent rien.
      (report.level === 'warning' || report.message.startsWith('Viewport') ? warnings : problems).push(`erreur remontée par l'application, ${text}`);
    }
    await route.fulfill({ status: 204, headers: { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type' } });
  });
  // Avant le démarrage de l'application seulement : ensuite elle retient ses erreurs.
  page.on('pageerror', (error) => problems.push(`erreur JavaScript : ${error.message}`));
  page.on('requestfailed', (request) => {
    const reason = request.failure()?.errorText ?? '';
    if (isApi(request.url()) && !/abort|cancel/i.test(reason)) problems.push(`appel API en échec : ${new URL(request.url()).pathname} (${reason})`);
  });
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (!isApi(response.url())) {
      // /cdn-cgi/ : les scripts que Cloudflare ajoute de lui-même.
      if (url.origin === origin && response.status() >= 400 && !url.pathname.startsWith('/cdn-cgi/')) problems.push(`fichier du site en ${response.status()} : ${url.pathname}`);
      return;
    }
    if (response.status() >= 500) problems.push(`appel API en ${response.status()} : ${new URL(response.url()).pathname}`);
    else if (response.status() < 300) apiAnswers++;
  });

  try {
    const response = await page.goto(new URL(path, base).href, { waitUntil: 'load', timeout: 30_000 });
    if (!response?.ok()) problems.push(`la page répond ${response?.status()}`);
    // Le temps des lectures qui suivent le premier rendu (défi du jour, identité).
    await page.waitForTimeout(SETTLE_MS);
    // Un titre ou du texte dans la page : ces pages sont prérendues, ce contrôle ne prouve donc que le HTML servi ; l'application est couverte par les contrôles
    // ci-dessus.
    if (!(await page.locator('h1').first().isVisible().catch(() => false)) && !(await page.locator('main').innerText().catch(() => '')).trim()) {
      problems.push('page vide');
    }
    if (needsApi && apiAnswers === 0) problems.push("aucun appel à l'API n'a abouti");
  } catch (error) {
    problems.push(`ouverture impossible : ${error.message.split('\n')[0]}`);
  } finally {
    await context.close();
  }
  return { problems, warnings };
}

const names = (process.env.SMOKE_BROWSERS || 'chromium,webkit').split(',');
let failed = false;
for (const name of names) {
  const { type, device, launch } = ENGINES[name];
  const browser = await type.launch(launch);
  for (const { path, needsApi } of PAGES) {
    const { problems, warnings } = await visit(browser, device, path, needsApi);
    console.log(`${problems.length === 0 ? 'OK ' : 'KO '} ${name} ${path}`);
    for (const warning of new Set(warnings)) console.log(`::warning title=${name} ${path}::${warning}`);
    for (const problem of new Set(problems)) console.log(`::error title=${name} ${path}::${problem}`);
    failed ||= problems.length > 0;
  }
  await browser.close();
}
process.exit(failed ? 1 : 0);
