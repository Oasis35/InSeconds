// Cohérence de la doc : ce que CLAUDE.md, les règles par chemin et docs/ citent existe encore.
// Lancé par le job `doc-coherence` de la CI (toujours joué : la doc ne lance aucun autre job) et à la main :
//   node .github/scripts/check-doc-coherence.mjs
// Contrôles : tests nommés (classes xUnit, `PiegeNN_…`, specs front), chemins et liens relatifs cités, globs `paths` des
// règles (une règle dont le glob ne correspond plus à rien n'est jamais chargée), numéro du prochain piège.
// Hors périmètre : docs/historique/ et docs/superpowers/ (récits datés), les chemins génériques (`*`, `<x>`, `…`) et les
// fichiers `.env*` (hors dépôt).

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOTS = ['src/back', 'src/front', 'docs', 'deploy', '.claude', '.github'];
const CLASS_TOKEN = /^[A-Z][A-Za-z0-9]*Tests?$/;
const PIEGE_TOKEN = /^Piege\d+_[A-Za-z0-9_]+$/;
const SPEC_TOKEN = /^[a-z0-9][a-z0-9.-]*\.spec\.ts$/;

export function isDocFile(file) {
  if (file.startsWith('docs/historique/') || file.startsWith('docs/superpowers/')) return false;
  if (!file.endsWith('.md')) return false;
  return (
    file === 'CLAUDE.md' ||
    file === 'README.md' ||
    file === 'README.fr.md' ||
    /^src\/(back|front)\/CLAUDE\.md$/.test(file) ||
    file.startsWith('.claude/rules/') ||
    file.startsWith('docs/')
  );
}

export function globToRegExp(glob) {
  let out = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      if (glob[i + 2] === '/') {
        out += '(?:.*/)?';
        i += 2;
      } else {
        out += '.*';
        i += 1;
      }
    } else if (c === '*') out += '[^/]*';
    else if (c === '?') out += '[^/]';
    else if (c === '{') out += '(?:';
    else if (c === '}') out += ')';
    else if (c === ',' ) out += '|';
    else out += c.replace(/[.+^$()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${out}$`);
}

function lineOf(text, index) {
  return text.slice(0, index).split('\n').length;
}

function stripCode(text) {
  // Les blocs ``` (commandes, exemples) ne citent pas de fichier à vérifier.
  return text.replace(/```[\s\S]*?```/g, (block) => block.replace(/[^\n]/g, ' '));
}

/** @param {{ files: string[], read: (file: string) => string }} ctx */
export function check({ files, read }) {
  const errors = [];
  const fileSet = new Set(files);
  const exists = (p) => fileSet.has(p) || files.some((f) => f.startsWith(`${p}/`));
  const csFiles = files.filter((f) => f.endsWith('.cs') && f.includes('/tests/'));
  const csText = csFiles.map((f) => read(f)).join('\n');
  const specNames = new Set(files.filter((f) => f.endsWith('.spec.ts')).map((f) => path.posix.basename(f)));
  const fail = (file, text, index, message) => errors.push(`${file}:${lineOf(text, index)} ${message}`);

  for (const file of files.filter(isDocFile)) {
    const text = stripCode(read(file));

    for (const m of text.matchAll(/`([^`\n]+)`/g)) {
      const token = m[1].trim();
      if (CLASS_TOKEN.test(token)) {
        const isProject = exists(`src/back/tests/InSeconds.${token}`);
        if (!isProject && !new RegExp(`\\b(class|record)\\s+${token}\\b`).test(csText)) fail(file, text, m.index, `classe de test introuvable : ${token}`);
      } else if (PIEGE_TOKEN.test(token)) {
        if (!new RegExp(`\\b${token}\\b`).test(csText)) fail(file, text, m.index, `test nommé introuvable : ${token}`);
      } else if (SPEC_TOKEN.test(token)) {
        if (!specNames.has(token)) fail(file, text, m.index, `spec front introuvable : ${token}`);
      } else if (ROOTS.some((r) => token === r || token.startsWith(`${r}/`)) && !/[\s*<>{}$|…]/.test(token)) {
        const target = token.replace(/:\d+(-\d+)?$/, '').replace(/\/$/, '');
        // Les fichiers `.env*` ne sont pas dans le dépôt (secrets du VPS) : cités, jamais vérifiables.
        if (!path.posix.basename(target).startsWith('.env') && !exists(target)) fail(file, text, m.index, `chemin introuvable : ${token}`);
      }
    }

    for (const m of text.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)) {
      const link = m[1];
      if (/^[a-z]+:/i.test(link) || link.startsWith('#')) continue;
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(file), link.split('#')[0])).replace(/\/$/, '');
      if (target && !exists(target)) fail(file, text, m.index, `lien relatif cassé : ${link}`);
    }
  }

  for (const file of files.filter((f) => f.startsWith('.claude/rules/') && f.endsWith('.md'))) {
    const front = /^---\n([\s\S]*?)\n---/.exec(read(file));
    // Seulement les éléments de la liste sous `paths:` (guillemets simples ou doubles retirés), pas un autre champ en liste.
    const block = front ? /^paths:\s*\n((?:[ \t]+-[^\n]*\n?)+)/m.exec(`${front[1]}\n`) : null;
    const globs = block ? [...block[1].matchAll(/^[ \t]+-\s*["']?([^"'\n]+?)["']?\s*$/gm)].map((g) => g[1]) : [];
    if (globs.length === 0) {
      errors.push(`${file}:1 aucun glob \`paths\` : la règle ne serait jamais chargée`);
      continue;
    }
    for (const glob of globs) {
      const re = globToRegExp(glob);
      if (!files.some((f) => re.test(f))) errors.push(`${file}:1 le glob \`paths\` ne correspond à aucun fichier : ${glob}`);
    }
  }

  if (fileSet.has('CLAUDE.md')) {
    const text = read('CLAUDE.md');
    const section = /## Pièges connus([\s\S]*?)(?=\n## )/.exec(text);
    const next = /le prochain piège prend le (\d+)/.exec(text);
    if (!section || !next) {
      errors.push('CLAUDE.md:1 section « ## Pièges connus » suivie d\'une autre section, ou phrase « le prochain piège prend le N », introuvable : contrôle du numéro impossible');
    } else {
      // Un numéro absent est un piège retiré, jamais repris : le prochain dépasse le dernier, sans être forcément le suivant.
      const numbers = [...section[1].matchAll(/^(\d+)\. /gm)].map((m) => Number(m[1]));
      const last = Math.max(...numbers);
      if (Number(next[1]) <= last) errors.push(`CLAUDE.md:${lineOf(text, next.index)} « le prochain piège prend le ${next[1]} » mais le piège ${last} existe déjà`);
    }
  }

  return errors;
}

function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const files = execFileSync('git', ['-c', 'core.quotePath=false', 'ls-files'], { cwd: root, encoding: 'utf8' })
    .split('\n')
    .filter((f) => f && existsSync(path.join(root, f)));
  const errors = check({ files, read: (f) => readFileSync(path.join(root, f), 'utf8') });
  if (errors.length > 0) {
    for (const e of errors) console.error(`::error::${e}`);
    console.error(`${errors.length} incohérence(s) dans la doc.`);
    process.exit(1);
  }
  console.log('Doc cohérente.');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
