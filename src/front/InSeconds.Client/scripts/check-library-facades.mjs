// Vérifie que chaque bibliothèque à façade n'est importée que par sa façade : `gsap` par `ui/motion/motion.ts`, `chart.js` par
// `ui/charts/chart.ts`, `@microsoft/signalr` par `live/data-access/live.feed.ts`. Sheriff ne voit pas les bibliothèques : ce script complète `sheriff verify` dans `npm run lint:arch`.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = fileURLToPath(new URL('../src/app/', import.meta.url));
export const FACADES = { gsap: 'ui/motion/motion.ts', 'chart.js': 'ui/charts/chart.ts', '@microsoft/signalr': 'live/data-access/live.feed.ts' };

function* filesIn(dir) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) yield* filesIn(path);
    else if (path.endsWith('.ts') && !path.endsWith('.spec.ts')) yield path;
  }
}

/** Les imports d'une bibliothèque hors de sa façade : `[{ file, line, library }]`. */
export function findViolations(files) {
  const violations = [];
  for (const { path, text } of files) {
    text.split('\n').forEach((line, index) => {
      for (const [library, facade] of Object.entries(FACADES)) {
        const name = library.replaceAll('.', String.raw`\.`);
        const imports = new RegExp(String.raw`from\s+['"]${name}(/[^'"]*)?['"]`).test(line);
        if (imports && path !== facade) violations.push({ file: path, line: index + 1, library });
      }
    });
  }
  return violations;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = [...filesIn(APP)].map(file => ({ path: relative(APP, file).split(sep).join('/'), text: readFileSync(file, 'utf8') }));
  const violations = findViolations(files);
  if (violations.length > 0) {
    console.error("Une bibliothèque à façade n'est importée que par sa façade :");
    for (const v of violations) console.error(`  ${v.file}:${v.line}  ${v.library} (façade : ${FACADES[v.library]})`);
    process.exit(1);
  }
  console.log('check-library-facades : gsap, chart.js et signalr ne sont importés que par leur façade.');
}
