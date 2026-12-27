// node --test .github/scripts/check-doc-coherence.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { check, globToRegExp, markdownLinks, MAX_INSTRUCTIONS_LENGTH } from './check-doc-coherence.mjs';

const PIEGES = '\n## Pièges connus\n\n1. un\n\nle prochain piège prend le 2.\n\n## Suite\n';

function run(tree) {
  return check({ files: Object.keys(tree), read: (f) => tree[f] });
}

const BASE = {
  'src/back/tests/InSeconds.UnitTests/FooTests.cs': 'public class FooTests { void Piege12_Truc() {} }',
  'src/back/tests/InSeconds.ArchitectureTests/X.cs': '',
  'src/front/InSeconds.Client/src/app/a.spec.ts': '',
  'docs/a.md': '# a',
};

test('une doc dont toutes les citations existent est cohérente', () => {
  const tree = {
    ...BASE,
    'CLAUDE.md': 'Voir `FooTests`, `Piege12_Truc`, `a.spec.ts`, `docs/a.md`, `src/back` et [la doc](docs/a.md).\n\n## Pièges connus\n\n1. un\n2. deux\n\nle prochain piège prend le 3.\n\n## Suite\n',
  };
  assert.deepEqual(run(tree), []);
});

test('une classe de test, un test nommé, une spec, un chemin ou un lien introuvable sont signalés', () => {
  const tree = {
    ...BASE,
    'CLAUDE.md': '`BarTests`\n`Piege99_Absent`\n`absent.spec.ts`\n`docs/absent.md`\n[x](docs/absent.md)\n' + PIEGES,
  };
  const errors = run(tree);
  assert.equal(errors.length, 5);
  assert.match(errors[0], /^CLAUDE\.md:1 classe de test introuvable : BarTests/);
  assert.match(errors[1], /test nommé introuvable : Piege99_Absent/);
  assert.match(errors[2], /spec front introuvable/);
  assert.match(errors[3], /chemin introuvable : docs\/absent\.md/);
  assert.match(errors[4], /lien relatif cassé/);
});

test('un nom de projet de tests, un chemin générique, un fichier .env et un bloc de code ne sont pas vérifiés', () => {
  const tree = {
    ...BASE,
    'CLAUDE.md': '`ArchitectureTests` `src/back/<x>/y` `src/front/**/z` `deploy/caddy/.env`\n```\n`docs/absent.md`\n```\n' + PIEGES,
  };
  assert.deepEqual(run(tree), []);
});

test("docs/historique n'est pas contrôlé", () => {
  const tree = { ...BASE, 'docs/historique/old.md': '`docs/absent.md` `GoneTests`' };
  assert.deepEqual(run(tree), []);
});

test("un glob `paths` qui ne correspond à rien, ou l'absence de glob, est signalé", () => {
  const tree = {
    ...BASE,
    '.claude/rules/ok.md': '---\npaths:\n  - "src/back/tests/**/FooTests.cs"\n---\n# ok\n',
    '.claude/rules/mort.md': '---\npaths:\n  - "src/back/Disparu/**"\n---\n# mort\n',
    '.claude/rules/sans.md': '# sans paths\n',
  };
  const errors = run(tree);
  assert.equal(errors.length, 2);
  assert.match(errors[0], /mort\.md:1 le glob/);
  assert.match(errors[1], /sans\.md:1 aucun glob/);
});

test('le numéro du prochain piège dépasse le dernier piège (un piège retiré laisse un trou)', () => {
  const doc = (next) => ({ ...BASE, 'CLAUDE.md': `## Pièges connus\n\n1. un\n7. sept\n\nle prochain piège prend le ${next}.\n\n## Suite\n` });
  assert.deepEqual(run(doc(8)), []);
  assert.deepEqual(run(doc(9)), []);
  const errors = run(doc(7));
  assert.equal(errors.length, 1);
  assert.match(errors[0], /prend le 7 » mais le piège 7 existe déjà/);
});

test('une section ou une phrase introuvable est signalée, pas sautée', () => {
  const errors = run({ ...BASE, 'CLAUDE.md': '## Pièges connus\n\n1. un\n' });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /contrôle du numéro impossible/);
});

test('les globs paths : guillemets simples, autres champs en liste ignorés', () => {
  const tree = {
    ...BASE,
    '.claude/rules/a.md': "---\ntools:\n  - Read\npaths:\n  - 'src/back/tests/**'\n---\n# a\n",
  };
  assert.deepEqual(run(tree), []);
});

test('globToRegExp : ** traverse les dossiers, * reste dans un dossier', () => {
  assert.ok(globToRegExp('src/**/Daily/**').test('src/back/tests/x/Daily/a.cs'));
  assert.ok(globToRegExp('a/**/b').test('a/b'));
  assert.ok(!globToRegExp('a/*.ts').test('a/b/c.ts'));
  assert.ok(globToRegExp('scripts/e2e-*').test('scripts/e2e-shard.mjs'));
});

test('markdownLinks : lit les liens sur une ligne, ignore ce qui n\'en est pas un', () => {
  const links = markdownLinks('voir [a](docs/a.md) et [b](https://x.y/z) \n](orphelin) ou [c](avec espace) ou [d](\n');
  assert.deepEqual(links.map((l) => l.link), ['docs/a.md', 'https://x.y/z']);
});

test('un CLAUDE.md ou une règle au-delà de la limite est signalé, pas un document de docs/', () => {
  const rule = (length) => '---\npaths:\n  - "src/back/tests/**"\n---\n'.padEnd(length, 'é');
  const tree = {
    ...BASE,
    '.claude/rules/juste.md': rule(MAX_INSTRUCTIONS_LENGTH),
    '.claude/rules/long.md': rule(MAX_INSTRUCTIONS_LENGTH + 1),
    'src/back/CLAUDE.md': 'a'.repeat(MAX_INSTRUCTIONS_LENGTH + 1),
    'docs/long.md': 'a'.repeat(MAX_INSTRUCTIONS_LENGTH + 1),
  };
  const errors = run(tree);
  assert.equal(errors.length, 2);
  assert.ok(errors.some((e) => /rules\/long\.md:1 40001 caractères/.test(e)));
  assert.ok(errors.some((e) => /src\/back\/CLAUDE\.md:1 40001 caractères/.test(e)));
});

test("un nom composé cité qui n'existe nulle part dans le code est signalé, un membre pointé compris", () => {
  const tree = {
    ...BASE,
    'src/back/InSeconds.Api/Modules/Social/ScoreRanking.cs': 'class ScoreRankingPolicy { const int MAX_SIZE = 1; }',
    'CLAUDE.md': '`ScoreRankingPolicy` `ScoreRankingPolicy.RankAsync()` `GroupRankingPolicy` `MAX_SIZE` `loadCount`' + PIEGES,
  };
  const errors = run(tree);
  assert.equal(errors.length, 3);
  assert.match(errors[0], /nom introuvable dans le code : RankAsync/);
  assert.match(errors[1], /nom introuvable dans le code : GroupRankingPolicy/);
  assert.match(errors[2], /nom introuvable dans le code : loadCount/);
});

test("un mot simple, un nom de fichier, un nom extérieur et une clé de réglage ne sont pas signalés", () => {
  const tree = {
    ...BASE,
    'src/front/InSeconds.Client/src/app/SystemPage.ts': '',
    'CLAUDE.md': '`Daily` `SystemPage` `markForCheck` `Daily:TracksPerChallenge`' + PIEGES,
  };
  assert.deepEqual(run(tree), []);
});

test('un nom qui ne vit que dans la doc ou dans ce contrôle ne compte pas comme du code', () => {
  const tree = {
    ...BASE,
    'docs/b.md': 'GoneThing',
    '.github/scripts/check-doc-coherence.test.mjs': 'GoneThing',
    'CLAUDE.md': '`GoneThing`' + PIEGES,
  };
  assert.equal(run(tree).length, 1);
});

test('les agents, les skills, le README des hooks et ceux de deploy sont contrôlés', () => {
  const tree = {
    ...BASE,
    '.claude/agents/a.md': '`docs/absent.md`',
    '.claude/skills/s/SKILL.md': '`docs/absent.md`',
    '.claude/hooks/README.md': '`docs/absent.md`',
    'deploy/infra/README.md': '`docs/absent.md`',
  };
  assert.equal(run(tree).length, 4);
});

test("un nom qui ne vit que dans une ancienne migration ne compte plus, celui du modèle courant si", () => {
  const tree = {
    ...BASE,
    'src/back/X/Migrations/20260101_Old.cs': 'old_table',
    'src/back/X/Migrations/XModelSnapshot.cs': 'live_table',
    'CLAUDE.md': '`old_table` `live_table`' + PIEGES,
  };
  const errors = run(tree);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /old_table/);
});
