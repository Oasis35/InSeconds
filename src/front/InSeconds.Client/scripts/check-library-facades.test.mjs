import assert from 'node:assert/strict';
import test from 'node:test';
import { findViolations } from './check-library-facades.mjs';

test('la façade peut importer sa bibliothèque', () => {
  assert.deepEqual(findViolations([{ path: 'ui/charts/chart.ts', text: "import { Chart } from 'chart.js';" }]), []);
  assert.deepEqual(findViolations([{ path: 'ui/motion/motion.ts', text: "import { gsap } from 'gsap';" }]), []);
});

test('un autre fichier est refusé, sous-chemin compris', () => {
  const v = findViolations([
    { path: 'admin/ui/x.ts', text: "import { Chart } from 'chart.js';" },
    { path: 'daily/ui/y.ts', text: "import { Draggable } from 'gsap/Draggable';" },
    { path: 'ui/charts/chart.ts', text: "import { gsap } from 'gsap';" },
  ]);
  assert.deepEqual(v.map(x => `${x.file}:${x.library}`), ['admin/ui/x.ts:chart.js', 'daily/ui/y.ts:gsap', 'ui/charts/chart.ts:gsap']);
});

test("un nom proche n'est pas la bibliothèque", () => {
  assert.deepEqual(findViolations([{ path: 'a.ts', text: "import x from 'chartjs-foo';" }]), []);
});
