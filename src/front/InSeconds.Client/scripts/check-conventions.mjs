// Conventions du front que rien ne contrôlait (src/front/CLAUDE.md, § Conventions) : complète `sheriff verify` dans `npm run lint:arch`.
//  - tout composant est en `OnPush` ;
//  - aucune couleur en hexadécimal dans un template (`var(--…)` : une couleur = un sens, `.claude/rules/front/direction-artistique.md`) ;
//  - un `.spec.ts` pour tout composant : les composants qui n'en avaient pas à l'introduction de ce contrôle sont listés dans
//    `components-without-spec.json` (cliquet : un composant de plus sans spec échoue, et un composant de la liste qui en a
//    reçu une doit en sortir) ;
//  - les modales passent par `ModalService` : seuls `ui/modal/modal.service.ts` et `core/version/version.service.ts` (dialogue
//    système de mise à jour, hors domaine) injectent le `Dialog` du CDK.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = fileURLToPath(new URL('../src/app/', import.meta.url));
const BASELINE = fileURLToPath(new URL('./components-without-spec.json', import.meta.url));

export const DIALOG_INJECTORS = ['ui/modal/modal.service.ts', 'core/version/version.service.ts'];

// Un hexadécimal dans un attribut de couleur d'un template (style, fill, stroke, stop-color, [style.x], [attr.fill]).
const HEX_IN_TEMPLATE = /(?:\bstyle|\bfill|\bstroke|\bstop-color|\[style\.[\w.-]+\]|\[attr\.(?:fill|stroke|stop-color)\])\s*=\s*(?:"[^"]*#[0-9a-fA-F]{3,8}\b[^"]*"|'[^']*#[0-9a-fA-F]{3,8}\b[^']*')/;

function* filesIn(dir) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) yield* filesIn(path);
    else yield path;
  }
}

/**
 * @param {{ path: string, text: string }[]} files fichiers de `src/app` (chemins relatifs, séparateur `/`)
 * @param {string[]} baseline composants sans spec tolérés
 * @returns {string[]} les violations, une ligne chacune
 */
export function findViolations(files, baseline) {
  const violations = [];
  const paths = new Set(files.map(f => f.path));

  for (const { path, text } of files) {
    if (path.endsWith('.spec.ts')) continue;

    if (path.endsWith('.ts') && /@Component\(/.test(text) && !text.includes('ChangeDetectionStrategy.OnPush')) {
      violations.push(`${path} : composant sans ChangeDetectionStrategy.OnPush`);
    }
    if ((path.endsWith('.html') || path.endsWith('.ts')) && HEX_IN_TEMPLATE.test(text)) {
      violations.push(`${path} : couleur en hexadécimal dans un template (utiliser var(--…))`);
    }
    if (path.endsWith('.ts') && /inject\(\s*Dialog\s*\)/.test(text) && !DIALOG_INJECTORS.includes(path)) {
      violations.push(`${path} : Dialog du CDK injecté hors de ModalService (passer par ModalService)`);
    }
    if (path.endsWith('.component.ts') && !paths.has(path.replace(/\.ts$/, '.spec.ts')) && !baseline.includes(path)) {
      violations.push(`${path} : composant sans .spec.ts`);
    }
  }

  for (const listed of baseline) {
    if (!paths.has(listed)) violations.push(`${listed} : listé dans components-without-spec.json mais introuvable (le retirer de la liste)`);
    else if (paths.has(listed.replace(/\.ts$/, '.spec.ts'))) violations.push(`${listed} : a maintenant un .spec.ts (le retirer de components-without-spec.json)`);
  }
  return violations;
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
  console.log('check-conventions : OnPush, couleurs, specs de composants et modales conformes.');
}
