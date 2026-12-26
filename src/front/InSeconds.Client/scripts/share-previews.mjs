// Aperçus des liens partagés. Les robots des messageries ne jouent pas le JavaScript : une invitation de groupe et un défi
// sur playlist reçoivent chacun une copie de la coquille (index.csr.html) avec leur titre et leur description, servie par
// nginx (nginx/nginx.conf). Textes fixes, sans donnée de joueur. Appelé après le build par Dockerfile.prod :
//   node scripts/share-previews.mjs <dossier construit>
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const PREVIEWS = [
  {
    file: 'share-group.html',
    title: 'Rejoins un groupe sur InSeconds',
    description: 'Le même défi chaque jour, un classement entre amis.',
  },
  {
    file: 'share-playlist.html',
    title: 'Un ami te défie au blind test',
    description: 'Des morceaux à reconnaître dès 0,5 s.',
  },
];

const TAGS = [
  ['property="og:title"', 'title'],
  ['name="twitter:title"', 'title'],
  ['property="og:description"', 'description'],
  ['name="twitter:description"', 'description'],
];

/** La coquille avec l'aperçu demandé ; une balise absente est une erreur (le build s'arrête plutôt que de livrer l'aperçu de l'accueil). */
export function withPreview(html, preview) {
  return TAGS.reduce((page, [selector, key]) => {
    const tag = new RegExp(`(<meta ${selector} content=")[^"]*(")`);
    if (!tag.test(page)) throw new Error(`share-previews : balise <meta ${selector}> absente`);
    return page.replace(tag, (_, before, after) => `${before}${preview[key]}${after}`);
  }, html);
}

export function writePreviews(directory) {
  const shell = readFileSync(join(directory, 'index.csr.html'), 'utf8');
  for (const preview of PREVIEWS) writeFileSync(join(directory, preview.file), withPreview(shell, preview));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) writePreviews(process.argv[2]);
