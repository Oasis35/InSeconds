// Cohérence de la doc : ce que CLAUDE.md, les règles par chemin, les agents, les skills et docs/ citent existe encore.
// Lancé par le job `doc-coherence` de la CI (toujours joué : la doc ne lance aucun autre job) et à la main (il lit l'arbre de travail,
// sans `git`, en ignorant `.git`, `node_modules`, `bin`, `obj`, `.angular`, `dist`) :
//   node .github/scripts/check-doc-coherence.mjs
// Contrôles : tests nommés (classes xUnit, `PiegeNN_…`, specs front), noms de classes, de fonctions et de constantes,
// chemins et liens relatifs cités, globs `paths` des
// règles (une règle dont le glob ne correspond plus à rien n'est jamais chargée), numéro du prochain piège, taille des
// `CLAUDE.md` et des règles (au-delà de la limite, Claude Code n'en charge que le début).
// Hors périmètre : docs/historique/ (récits datés), les chemins génériques (`*`, `<x>`, `…`) et les
// fichiers `.env*` (hors dépôt).

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOTS = ['src/back', 'src/front', 'docs', 'deploy', '.claude', '.github'];
const CLASS_TOKEN = /^[A-Z]\w*Tests?$/;
const PIEGE_TOKEN = /^Piege\d+_\w+$/;
const SPEC_TOKEN = /^[a-z0-9][a-z0-9.-]*\.spec\.ts$/;
/** Un nom cité, seul ou pointé (`Type.Membre`), parenthèses vides comprises. */
const NAME_TOKEN = /^[A-Za-z_]\w*(\.[A-Za-z_]\w*)*(\(\))?$/;
/** Seuls les noms composés désignent à coup sûr du code : `loadCount`, `ScoreRanking`, `MAX_LENGTH`, `play_sessions`. Un mot simple passe. */
const COMPOUND_NAME = /[a-z0-9][A-Z]|^[A-Z][A-Z0-9]*_[A-Z0-9_]+$|[a-z]_[a-z]/;
/** Fichiers lus pour savoir quels noms existent : le code et la configuration, jamais la doc. */
const CODE_EXTENSIONS = new Set('cs csproj props slnx ts js mjs json html css sql sh yml yaml toml conf template service timer xml'.split(' '));
const isCodeFile = (file) => {
  const name = path.posix.basename(file);
  return name === 'Caddyfile' || name.startsWith('Dockerfile') || CODE_EXTENSIONS.has(path.posix.extname(name).slice(1));
};
/** Noms cités que le code n'écrit pas : bibliothèques, outils, variables de GitHub, gabarits de nom. Un nom n'entre ici que s'il n'est pas à nous. */
export const EXTERNAL_NAMES = new Set([
  'AlterColumn',
  'CAP_NET_BIND_SERVICE',
  'DeleteData',
  'DomSanitizer',
  'DropColumn',
  'DropForeignKey',
  'DropPrimaryKey',
  'DropSchema',
  'ExecuteDelete',
  '_PiegeNN',
  'crossOrigin',
  'head_ref',
  'inseconds_deezer_budget_wait_seconds', // le code écrit `inseconds.deezer.budget_wait`, l'export ajoute l'unité
  'markForCheck',
  'ngModel',
  'pg_stat_statements',
  'pg_trgm',
  'provideClientHydration',
  'provideX',
]);
/** Au-delà, Claude Code tronque une règle à `paths` (fenêtre de 200 000 tokens) ; même plafond pour les `CLAUDE.md`. */
export const MAX_INSTRUCTIONS_LENGTH = 40_000;
const SKIPPED_DIRECTORIES = new Set(['.git', 'node_modules', 'bin', 'obj', '.angular', 'dist', 'coverage', 'playwright-report', 'playwright-results', 'test-results', 'TestResults', '.vitest', 'tmp', 'worktrees']);

export function isDocFile(file) {
  if (file.startsWith('docs/historique/')) return false;
  if (!file.endsWith('.md')) return false;
  return (
    file === 'CLAUDE.md' ||
    file === 'README.md' ||
    file === 'README.fr.md' ||
    /^src\/(back|front)\/CLAUDE\.md$/.test(file) ||
    file.startsWith('.claude/rules/') ||
    file.startsWith('.claude/agents/') ||
    file.startsWith('.claude/skills/') ||
    file === '.claude/hooks/README.md' ||
    /^deploy\/.*README\.md$/.test(file) ||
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
    else if (c === ',') out += '|';
    else out += c.replace(/[.+^$()|[\]\\]/g, String.raw`\$&`);
  }
  return new RegExp(`^${out}$`);
}

const lineOf = (text, index) => text.slice(0, index).split('\n').length;

/** Les blocs ``` (commandes, exemples) ne citent pas de fichier à vérifier : blanchis, les numéros de ligne restent. */
function stripCode(text) {
  const parts = text.split('```');
  return parts.map((part, i) => (i % 2 === 1 ? part.replace(/[^\n]/g, ' ') : part)).join('   ');
}

const isNotEvidence = (file) =>
  file.startsWith('.github/scripts/check-doc-coherence') || file.endsWith('settings.local.json') || (file.includes('/Migrations/') && !file.endsWith('ModelSnapshot.cs'));

/** Tous les mots du code, plus les morceaux des chemins (un nom de fichier ou de dossier se cite comme un nom). */
function codeNames({ files, read }) {
  const names = new Set();
  for (const file of files) {
    for (const part of file.split(/[/.-]/)) names.add(part);
    // Ce script et ses tests citent des noms disparus ou inventés, les réglages locaux ne sont pas en CI, et une migration passée
    // garde les noms retirés depuis (le modèle courant, `*ModelSnapshot.cs`, fait foi) : aucun ne prouve rien.
    if (!isCodeFile(file) || isNotEvidence(file)) continue;
    for (const [word] of read(file).matchAll(/[A-Za-z_]\w*/g)) names.add(word);
  }
  return names;
}

/** Le contexte d'un contrôle : les fichiers, leur contenu et de quoi signaler une erreur. */
function makeContext({ files, read }) {
  const fileSet = new Set(files);
  const csText = files.filter((f) => f.endsWith('.cs') && f.includes('/tests/')).map((f) => read(f)).join('\n');
  return {
    files,
    read,
    errors: [],
    csText,
    names: codeNames({ files, read }),
    specNames: new Set(files.filter((f) => f.endsWith('.spec.ts')).map((f) => path.posix.basename(f))),
    has: (p) => fileSet.has(p),
    exists: (p) => fileSet.has(p) || files.some((f) => f.startsWith(`${p}/`)),
  };
}

const fail = (ctx, file, text, index, message) => ctx.errors.push(`${file}:${lineOf(text, index)} ${message}`);

/** Un texte entre accents graves cité par la doc : classe de test, test nommé, spec, chemin ou nom du code. */
function checkToken(ctx, file, text, match) {
  const token = match[1].trim();
  if (CLASS_TOKEN.test(token)) {
    const isProject = ctx.exists(`src/back/tests/InSeconds.${token}`);
    if (!isProject && !new RegExp(String.raw`\b(class|record)\s+${token}\b`).test(ctx.csText)) fail(ctx, file, text, match.index, `classe de test introuvable : ${token}`);
  } else if (PIEGE_TOKEN.test(token)) {
    if (!new RegExp(String.raw`\b${token}\b`).test(ctx.csText)) fail(ctx, file, text, match.index, `test nommé introuvable : ${token}`);
  } else if (SPEC_TOKEN.test(token)) {
    if (!ctx.specNames.has(token)) fail(ctx, file, text, match.index, `spec front introuvable : ${token}`);
  } else if (ROOTS.some((r) => token === r || token.startsWith(`${r}/`)) && !/[\s*<>{}$|…]/.test(token)) {
    checkPath(ctx, file, text, match.index, token);
  } else if (NAME_TOKEN.test(token)) {
    checkNames(ctx, file, text, match.index, token);
  }
}

function checkPath(ctx, file, text, index, token) {
  const target = token.replace(/:\d+(-\d+)?$/, '').replace(/\/$/, '');
  // Les fichiers `.env*` ne sont pas dans le dépôt (secrets du VPS) : cités, jamais vérifiables.
  if (!path.posix.basename(target).startsWith('.env') && !ctx.exists(target)) fail(ctx, file, text, index, `chemin introuvable : ${token}`);
}

function checkNames(ctx, file, text, index, token) {
  for (const name of token.replace('()', '').split('.')) {
    if (COMPOUND_NAME.test(name) && !ctx.names.has(name) && !EXTERNAL_NAMES.has(name)) fail(ctx, file, text, index, `nom introuvable dans le code : ${name}`);
  }
}

/** Les liens Markdown `[texte](cible)` d'un texte, sans expression régulière à retour arrière : `{ index, link }`. */
export function markdownLinks(text) {
  const links = [];
  let from = text.indexOf('](');
  while (from >= 0) {
    const lineStart = text.lastIndexOf('\n', from) + 1;
    const close = text.indexOf(')', from + 2);
    const link = close < 0 ? '' : text.slice(from + 2, close);
    if (text.lastIndexOf('[', from) >= lineStart && link.length > 0 && !/\s/.test(link)) links.push({ index: from, link });
    from = text.indexOf('](', from + 2);
  }
  return links;
}

function checkLink(ctx, file, text, match) {
  const link = match.link;
  if (/^[a-z]+:/i.test(link) || link.startsWith('#')) return;
  const target = path.posix.normalize(path.posix.join(path.posix.dirname(file), link.split('#')[0])).replace(/\/$/, '');
  if (target && !ctx.exists(target)) fail(ctx, file, text, match.index, `lien relatif cassé : ${link}`);
}

function checkCitations(ctx) {
  for (const file of ctx.files.filter(isDocFile)) {
    const text = stripCode(ctx.read(file));
    for (const m of text.matchAll(/`([^`\n]+)`/g)) checkToken(ctx, file, text, m);
    for (const m of markdownLinks(text)) checkLink(ctx, file, text, m);
  }
}

/** Les globs de la liste sous `paths:` du front matter (guillemets simples ou doubles retirés), pas ceux d'un autre champ. */
export function pathGlobs(text) {
  if (!text.startsWith('---\n')) return [];
  const end = text.indexOf('\n---', 4);
  if (end < 0) return [];
  const globs = [];
  let inPaths = false;
  for (const line of text.slice(4, end).split('\n')) {
    if (/^\S/.test(line)) inPaths = line.trimEnd() === 'paths:';
    else if (inPaths && line.trimStart().startsWith('-')) globs.push(line.trimStart().slice(1).trim().replace(/^["']|["']$/g, ''));
  }
  return globs;
}

function checkRuleGlobs(ctx) {
  for (const file of ctx.files.filter((f) => f.startsWith('.claude/rules/') && f.endsWith('.md'))) {
    const globs = pathGlobs(ctx.read(file));
    if (globs.length === 0) ctx.errors.push(`${file}:1 aucun glob \`paths\` : la règle ne serait jamais chargée`);
    for (const glob of globs) {
      const re = globToRegExp(glob);
      if (!ctx.files.some((f) => re.test(f))) ctx.errors.push(`${file}:1 le glob \`paths\` ne correspond à aucun fichier : ${glob}`);
    }
  }
}

const isInstructionsFile = (file) => /^(src\/(back|front)\/)?CLAUDE\.md$/.test(file) || (file.startsWith('.claude/rules/') && file.endsWith('.md'));

function checkInstructionsLength(ctx) {
  for (const file of ctx.files.filter(isInstructionsFile)) {
    const { length } = ctx.read(file);
    if (length > MAX_INSTRUCTIONS_LENGTH) ctx.errors.push(`${file}:1 ${length} caractères, ${MAX_INSTRUCTIONS_LENGTH} au plus : découper le fichier par sujet`);
  }
}

/** Les numéros des pièges listés sous `## Pièges connus`, jusqu'à la section suivante. */
function piegeNumbers(text) {
  const start = text.indexOf('## Pièges connus');
  if (start < 0) return null;
  const end = text.indexOf('\n## ', start + 1);
  if (end < 0) return null;
  return [...text.slice(start, end).matchAll(/^(\d+)\. /gm)].map((m) => Number(m[1]));
}

function checkNextPiege(ctx) {
  if (!ctx.has('CLAUDE.md')) return;
  const text = ctx.read('CLAUDE.md');
  const numbers = piegeNumbers(text);
  const next = /le prochain piège prend le (\d+)/.exec(text);
  if (!numbers || !next) {
    ctx.errors.push("CLAUDE.md:1 section « ## Pièges connus » suivie d'une autre section, ou phrase « le prochain piège prend le N », introuvable : contrôle du numéro impossible");
    return;
  }
  // Un numéro absent est un piège retiré, jamais repris : le prochain dépasse le dernier, sans être forcément le suivant.
  const last = Math.max(...numbers);
  if (Number(next[1]) <= last) ctx.errors.push(`CLAUDE.md:${lineOf(text, next.index)} « le prochain piège prend le ${next[1]} » mais le piège ${last} existe déjà`);
}

/** @param {{ files: string[], read: (file: string) => string }} input */
export function check(input) {
  const ctx = makeContext(input);
  checkCitations(ctx);
  checkRuleGlobs(ctx);
  checkNextPiege(ctx);
  checkInstructionsLength(ctx);
  return ctx.errors;
}

function* filesIn(directory, root) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRECTORIES.has(entry.name)) yield* filesIn(path.join(directory, entry.name), root);
    } else {
      yield path.relative(root, path.join(directory, entry.name)).split(path.sep).join('/');
    }
  }
}

function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const files = [...filesIn(root, root)];
  const errors = check({ files, read: (f) => readFileSync(path.join(root, f), 'utf8') });
  if (errors.length > 0) {
    for (const e of errors) console.error(`::error::${e}`);
    console.error(`${errors.length} incohérence(s) dans la doc.`);
    process.exit(1);
  }
  console.log('Doc cohérente.');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
