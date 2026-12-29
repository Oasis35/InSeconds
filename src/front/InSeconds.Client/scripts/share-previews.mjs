// Aperçus des liens partagés. Les robots des messageries ne jouent pas le JavaScript : le défi du jour, une invitation de
// groupe et un défi sur playlist reçoivent chacun une copie de la coquille (index.csr.html) avec leur titre et leur description, servie par
// nginx (nginx/nginx.conf). Textes fixes, sans donnée de joueur. Appelé après le build par Dockerfile.prod :
//   node scripts/share-previews.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const PREVIEWS = [
  {
    file: 'share-daily.html',
    title: 'Tu fais mieux ?',
    description: 'Le blind test du jour, le même pour tout le monde.',
    image: false,
  },
  {
    file: 'share-group.html',
    title: 'Viens jouer avec nous',
    description: 'Un blind test par jour, et on compare les scores.',
  },
  {
    file: 'share-playlist.html',
    title: 'Tu les reconnais ?',
    description: 'Un blind test sur une playlist.',
  },
];

const TAGS = [
  ['property="og:title"', 'title'],
  ['name="twitter:title"', 'title'],
  ['property="og:description"', 'description'],
  ['name="twitter:description"', 'description'],
];

/** Les balises de l'image de l'aperçu (`og:image`, ses dimensions et son texte, `twitter:image`). */
const IMAGE_TAGS = /\s*<meta (?:property="og:image(?::\w+)?"|name="twitter:image") content="[^"]*">/g;
const LARGE_CARD = '<meta name="twitter:card" content="summary_large_image">';

/** Sans image : les balises retirées, et la carte de X en petit format. */
function withoutImage(html) {
  if (!html.includes(LARGE_CARD)) throw new Error('share-previews : balise <meta name="twitter:card"> absente');
  return html.replace(IMAGE_TAGS, '').replace(LARGE_CARD, '<meta name="twitter:card" content="summary">');
}

/** La coquille avec l'aperçu demandé ; une balise absente est une erreur (le build s'arrête plutôt que de livrer l'aperçu de l'accueil). */
export function withPreview(html, preview) {
  const shell = preview.image === false ? withoutImage(html) : html;
  return TAGS.reduce((page, [selector, key]) => {
    const tag = new RegExp(`(<meta ${selector} content=")[^"]*(")`);
    if (!tag.test(page)) throw new Error(`share-previews : balise <meta ${selector}> absente`);
    return page.replace(tag, (_, before, after) => `${before}${preview[key]}${after}`);
  }, shell);
}

// Dossier fixe (celui d'angular.json), pas un argument : aucun chemin venu de l'extérieur.
const OUTPUT = new URL('../dist/InSeconds.Client/browser/', import.meta.url);

function writePreviews() {
  const shell = readFileSync(new URL('index.csr.html', OUTPUT), 'utf8');
  for (const preview of PREVIEWS) writeFileSync(new URL(preview.file, OUTPUT), withPreview(shell, preview));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) writePreviews();
