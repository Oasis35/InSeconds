import { resolve } from 'node:path';

/** La copie du build servie (`copy-site.mjs`), qu'une spec modifie pour « déployer » une nouvelle version. */
export const SITE_DIR = resolve(__dirname, '../dist/e2e-pwa-site');
