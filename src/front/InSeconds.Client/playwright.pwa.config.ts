import { defineConfig, devices } from '@playwright/test';

// Les parcours qui ont besoin du service worker (mise à jour de l'application, notifications) : joués sur un build qui le contient,
// là où playwright.config.ts le bloque. `npm run e2e:pwa` construit puis joue ; les ports sont ceux des E2E.
const ci = !!process.env['CI'];
const sitePort = ci ? 5176 : 5178;
const apiPort = ci ? 5175 : 5177;
const e2eDbConnection = process.env['E2E_DB_CONNECTION'];

export default defineConfig({
  testDir: './e2e-pwa',
  testMatch: '*.spec.ts',
  timeout: 90_000,
  expect: { timeout: 20_000 },
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  workers: 1,
  reporter: ci ? [['github'], ['html', { open: 'never', outputFolder: 'playwright-report' }], ['json', { outputFile: 'playwright-results/results.json' }]] : 'list',
  use: { baseURL: `http://localhost:${sitePort}`, serviceWorkers: 'allow', trace: 'on-first-retry' },
  // `channel: 'chromium'` : le navigateur complet, sans fenêtre. Le « headless shell » par défaut refuse les notifications.
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], channel: 'chromium' } }],
  webServer: [
    ...(ci
      ? []
      : [{
          command: `dotnet run --no-launch-profile --project ../../back/InSeconds.Api.Testing/InSeconds.Api.Testing.csproj --urls http://localhost:${apiPort}`,
          url: `http://localhost:${apiPort}/health`,
          timeout: 180_000,
          env: {
            ASPNETCORE_ENVIRONMENT: 'Testing',
            E2E_FRONT_PORT: String(sitePort),
            ...(e2eDbConnection ? { ConnectionStrings__DefaultConnection: e2eDbConnection } : {}),
          },
        }]),
    {
      command: `node e2e-pwa/copy-site.mjs && npx --no-install vite preview --config e2e-pwa/vite.preview.mjs --port ${sitePort}`,
      url: `http://localhost:${sitePort}`,
      env: { E2E_API_PORT: String(apiPort) },
    },
  ],
});
