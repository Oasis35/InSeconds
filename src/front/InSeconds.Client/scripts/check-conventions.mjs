// Conventions du front que rien ne contrôlait (src/front/CLAUDE.md, § Conventions) : complète `sheriff verify` dans `npm run lint:arch`.
//  - chaque `@Component` est en `OnPush` ;
//  - aucune couleur en hexadécimal dans un template (`var(--…)` : une couleur = un sens, `.claude/rules/front/direction-artistique.md`) ;
//  - un `.spec.ts` pour tout composant (fichier de `@Component` nommé `.component`, `.page`, `.dialog` ou `.sheet`) : ceux qui n'en
//    avaient pas à l'introduction de ce contrôle sont listés dans `components-without-spec.json` (cliquet : un composant de plus
//    sans spec échoue, et un composant de la liste qui en a reçu une doit en sortir) ;
//  - aucun texte sous 12 px (`text-[Npx]` ou `font-size: Npx` avec N < 12), sauf les graduations de `TEXT_BELOW_12PX_ALLOWED` ;
//  - les modales passent par `ModalService` : seuls `ui/modal/modal.service.ts` et `core/version/version.service.ts` (dialogue
//    système de mise à jour, hors domaine) importent le `Dialog` du CDK (`DialogRef` et `DIALOG_DATA`, eux, se lisent partout).
// Limites : l'hexadécimal n'est lu que dans les attributs `style`, `fill`, `stroke`, `stop-color`, `[style.x]` et `[attr.fill|stroke|stop-color]`
// (pas `[style]` ni `[ngStyle]`, pas les `styles:` d'un composant) ; `url(#id)` n'est pas une couleur.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = fileURLToPath(new URL('../src/app/', import.meta.url));
const BASELINE = fileURLToPath(new URL('./components-without-spec.json', import.meta.url));

export const DIALOG_IMPORTERS = ['ui/modal/modal.service.ts', 'core/version/version.service.ts'];

const HEX_COLOR = String.raw`(?<!url\()#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b`;
const HEX_IN_TEMPLATE = new RegExp(
  String.raw`(?:\bstyle|\bfill|\bstroke|\bstop-color|\[style\.[\w.-]+\]|\[attr\.(?:fill|stroke|stop-color)\])\s*=\s*(?:"[^"]*${HEX_COLOR}[^"]*"|'[^']*${HEX_COLOR}[^']*')`,
);
/** Les seuls fichiers qui gardent du texte sous 12 px : 8 colonnes dans 216 px (graphique des temps, 10 px). */
export const TEXT_BELOW_12PX_ALLOWED = ['gameplay/ui/guess-time-chart/guess-time-chart.component.ts'];
const SMALL_TEXT = /\btext-\[(?:[0-9]|1[01])(?:\.\d+)?px\]|font-size\s*:\s*(?:[0-9]|1[01])(?:\.\d+)?px/;
const CDK_DIALOG_IMPORT = /import\s*\{[^}]*\bDialog\b[^}]*\}\s*from\s*['"]@angular\/cdk\/dialog['"]/;
const COMPONENT_FILE = /\.(component|page|dialog|sheet)\.ts$/;

function* filesIn(dir) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) yield* filesIn(path);
    else yield path;
  }
}

const count = (text, pattern) => (text.match(pattern) ?? []).length;

/** Les violations d'un fichier : `{ path, text }`, avec l'ensemble des chemins pour trouver son spec. */
function fileViolations({ path, text }, paths, baseline) {
  const violations = [];
  const components = path.endsWith('.ts') ? count(text, /@Component\(/g) : 0;

  // Un `@Component` de plus que de `changeDetection: ChangeDetectionStrategy.OnPush` : un composant n'est pas en OnPush.
  if (components > count(text, /changeDetection\s*:\s*ChangeDetectionStrategy\.OnPush/g)) {
    violations.push(`${path} : composant sans changeDetection: ChangeDetectionStrategy.OnPush`);
  }
  if ((path.endsWith('.html') || path.endsWith('.ts')) && HEX_IN_TEMPLATE.test(text)) {
    violations.push(`${path} : couleur en hexadécimal dans un template (utiliser var(--…))`);
  }
  if ((path.endsWith('.html') || path.endsWith('.ts')) && SMALL_TEXT.test(text) && !TEXT_BELOW_12PX_ALLOWED.includes(path)) {
    violations.push(`${path} : texte sous 12 px (utiliser text-xs, 12 px au moins)`);
  }
  if (path.endsWith('.ts') && CDK_DIALOG_IMPORT.test(text) && !DIALOG_IMPORTERS.includes(path)) {
    violations.push(`${path} : Dialog du CDK importé hors de ModalService (passer par ModalService)`);
  }
  if (components > 0 && COMPONENT_FILE.test(path) && !paths.has(path.replace(/\.ts$/, '.spec.ts')) && !baseline.includes(path)) {
    violations.push(`${path} : composant sans .spec.ts`);
  }
  return violations;
}

/** La liste des composants sans spec : un composant introuvable ou devenu testé doit en sortir. */
function baselineViolations(paths, baseline) {
  return baseline.flatMap(listed => {
    if (!paths.has(listed)) return [`${listed} : listé dans components-without-spec.json mais introuvable (le retirer de la liste)`];
    if (paths.has(listed.replace(/\.ts$/, '.spec.ts'))) return [`${listed} : a maintenant un .spec.ts (le retirer de components-without-spec.json)`];
    return [];
  });
}

/**
 * @param {{ path: string, text: string }[]} files fichiers de `src/app` (chemins relatifs, séparateur `/`)
 * @param {string[]} baseline composants sans spec tolérés
 * @returns {string[]} les violations, une ligne chacune
 */
export function findViolations(files, baseline) {
  const paths = new Set(files.map(f => f.path));
  const perFile = files.filter(f => !f.path.endsWith('.spec.ts')).flatMap(f => fileViolations(f, paths, baseline));
  return [...perFile, ...baselineViolations(paths, baseline)];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = [...filesIn(APP)]
    .filter(file => file.endsWith('.ts') || file.endsWith('.html'))
    .map(file => ({ path: relative(APP, file).split(sep).join('/'), text: readFileSync(file, 'utf8') }));
  const violations = findViolations(files, JSON.parse(readFileSync(BASELINE, 'utf8')));
  if (violations.length > 0) {
    console.error('Conventions du front non respectées :');
    for (const v of violations) console.error(`  ${v}`);
    process.exit(1);
  }
  console.log('check-conventions : OnPush, couleurs, specs de composants, texte de 12 px au moins et modales conformes.');
}
