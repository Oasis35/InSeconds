// Aperçus des liens partagés. Les robots des messageries ne jouent pas le JavaScript : le défi du jour, une invitation de
// groupe et un défi sur playlist reçoivent chacun une copie de la coquille (index.csr.html) avec leur titre, leur description et leur
// petite image, servie par nginx (nginx/nginx.conf). Pour un groupe et une playlist, le titre écrit ici est celui de secours : nginx le
// remplace au passage par celui du lien (`titleFrom`, nginx/share-links.conf.template). Appelé après le build par Dockerfile.prod :
//   node scripts/share-previews.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const PREVIEWS = [
  {
    file: 'share-daily.html',
    title: 'Tu fais mieux ?',
    description: 'Le blind test du jour, le même pour tout le monde.',
  },
  {
    file: 'share-group.html',
    title: 'Viens jouer avec nous',
    titleFrom: '/share-title/group',
    description: 'Un blind test par jour, et on compare.',
    image: { path: '/share/group.png', alt: 'Un podium dont la première place est libre' },
  },
  {
    file: 'share-playlist.html',
    title: 'Tu les reconnais ?',
    titleFrom: '/share-title/playlist',
    description: "Quelques secondes pour trouver l'artiste et le titre.",
    // L'image du lien (nginx met le code à la place de l'instruction SSI) : la pochette dans le cadre du jeu, ou `/share/playlist.png` sans pochette.
    image: { path: '/share/playlist/<!--# echo var="share_code" -->', alt: "La playlist à deviner, avec un point d'interrogation" },
  },
];

/** Le site qui sert les images ; le staging passe le sien (`SHARE_ORIGIN`, posé par Dockerfile.prod). */
const DEFAULT_ORIGIN = 'https://inseconds.cc';

/** Côté des images, en pixels (`public/share/` et `PlaylistShareImage.Size` côté API) : assez petit pour que les messageries gardent une vignette. */
export const IMAGE_SIZE = 280;

/** Les balises que l'aperçu remplace : titre, description, image (ses dimensions et son texte), carte de X. */
const PREVIEW_TAGS = /<meta (?:property="og:(?:title|description|image(?::\w+)?)"|name="twitter:(?:card|title|description|image)") content="[^"]*">/g;
const REQUIRED = ['property="og:title"', 'name="twitter:title"', 'property="og:description"', 'name="twitter:description"', 'property="og:image"', 'name="twitter:card"'];

const property = (name, content) => `<meta property="${name}" content="${content}">`;
const named = (name, content) => `<meta name="${name}" content="${content}">`;

/** Le titre, ou le titre du lien demandé par nginx (inclusion SSI) avec celui-ci en secours si l'API ne répond rien. */
function titleTags({ title, titleFrom }) {
  const tags = property('og:title', title) + named('twitter:title', title);
  return titleFrom ? `<!--# block name="title" -->${tags}<!--# endblock --><!--# include virtual="${titleFrom}" stub="title" -->` : tags;
}

function imageTags({ image }, origin) {
  if (!image) return '';
  const url = origin + image.path;
  return (
    property('og:image', url) +
    property('og:image:width', IMAGE_SIZE) +
    property('og:image:height', IMAGE_SIZE) +
    property('og:image:alt', image.alt) +
    named('twitter:image', url)
  );
}

/** La coquille avec l'aperçu demandé ; une balise absente est une erreur (le build s'arrête plutôt que de livrer l'aperçu de l'accueil). */
export function withPreview(html, preview, origin = DEFAULT_ORIGIN) {
  for (const tag of REQUIRED) if (!html.includes(`<meta ${tag} content="`)) throw new Error(`share-previews : balise <meta ${tag}> absente`);
  const tags =
    titleTags(preview) +
    property('og:description', preview.description) +
    named('twitter:description', preview.description) +
    imageTags(preview, origin) +
    named('twitter:card', 'summary');
  return html.replace(PREVIEW_TAGS, '').replace('</head>', () => `${tags}</head>`);
}

// Dossier fixe (celui d'angular.json), pas un argument : aucun chemin venu de l'extérieur.
const OUTPUT = new URL('../dist/InSeconds.Client/browser/', import.meta.url);

function writePreviews() {
  const shell = readFileSync(new URL('index.csr.html', OUTPUT), 'utf8');
  for (const preview of PREVIEWS) writeFileSync(new URL(preview.file, OUTPUT), withPreview(shell, preview, process.env.SHARE_ORIGIN || DEFAULT_ORIGIN));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) writePreviews();
