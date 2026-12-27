// La copie du build que les E2E servent : `app-update.spec.ts` la modifie pour « déployer » une nouvelle version, le build reste intact.
import { cpSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const site = fileURLToPath(new URL('../dist/e2e-pwa-site', import.meta.url));
rmSync(site, { recursive: true, force: true });
cpSync(fileURLToPath(new URL('../dist/e2e-pwa/browser', import.meta.url)), site, { recursive: true });
