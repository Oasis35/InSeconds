import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** La copie du build que `site.mjs` sert, et qu'une spec modifie pour « déployer » une nouvelle version. */
export const SITE_DIR = join(tmpdir(), 'inseconds-e2e-pwa');
