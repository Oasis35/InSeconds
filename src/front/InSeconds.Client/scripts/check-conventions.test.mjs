import assert from 'node:assert/strict';
import test from 'node:test';
import { findViolations } from './check-conventions.mjs';

const component = (extra = '') => `@Component({ changeDetection: ChangeDetectionStrategy.OnPush, template: \`<p ${extra}></p>\` }) export class X {}`;

test('un composant en OnPush avec son spec est conforme', () => {
  const files = [{ path: 'a/x.component.ts', text: component() }, { path: 'a/x.component.spec.ts', text: '' }];
  assert.deepEqual(findViolations(files, []), []);
});

test('un composant sans OnPush est refusé', () => {
  const files = [{ path: 'a/x.component.ts', text: '@Component({ template: "" }) export class X {}' }, { path: 'a/x.component.spec.ts', text: '' }];
  assert.deepEqual(findViolations(files, []), ['a/x.component.ts : composant sans changeDetection: ChangeDetectionStrategy.OnPush']);
});

test('deux composants dans un fichier dont un seul est en OnPush : refusé ; un commentaire ne suffit pas', () => {
  const two = component() + '@Component({ template: "" }) export class Y {}';
  assert.equal(findViolations([{ path: 'a/x.component.ts', text: two }, { path: 'a/x.component.spec.ts', text: '' }], []).length, 1);
  const commented = '// ChangeDetectionStrategy.OnPush\n@Component({ template: "" }) export class Z {}';
  assert.equal(findViolations([{ path: 'a/z.component.ts', text: commented }, { path: 'a/z.component.spec.ts', text: '' }], []).length, 1);
});

test('une page, un dialogue ou une feuille avec @Component ont aussi besoin d\'un spec', () => {
  assert.deepEqual(findViolations([{ path: 'a/x.page.ts', text: component() }], []), ['a/x.page.ts : composant sans .spec.ts']);
  assert.deepEqual(findViolations([{ path: 'a/guard.ts', text: 'export const g = 1;' }], []), []);
});

test('url(#id) dans un fill n\'est pas une couleur', () => {
  assert.deepEqual(findViolations([{ path: 'a/x.html', text: '<path fill="url(#fade)"/>' }], []), []);
});

test('un hexadécimal dans un attribut de couleur est refusé, une référence de template ou un var(--) non', () => {
  assert.equal(findViolations([{ path: 'a/x.html', text: '<svg><path fill="#ff9500"/></svg>' }], []).length, 1);
  assert.equal(findViolations([{ path: 'a/x.html', text: '<div style="color: #fff; margin: 0">' }], []).length, 1);
  assert.equal(findViolations([{ path: 'a/y.component.ts', text: component('[style.background]="\'#0b081e\'"') }, { path: 'a/y.component.spec.ts', text: '' }], []).length, 1);
  assert.deepEqual(findViolations([{ path: 'a/x.html', text: '<input #bar><div style="color: var(--cyan)"><!-- #609 -->' }], []), []);
});

test('un composant sans spec est refusé hors de la liste, toléré dedans', () => {
  const files = [{ path: 'a/x.component.ts', text: component() }];
  assert.deepEqual(findViolations(files, []), ['a/x.component.ts : composant sans .spec.ts']);
  assert.deepEqual(findViolations(files, ['a/x.component.ts']), []);
});

test('la liste se vide : un composant devenu testé ou disparu doit en sortir', () => {
  const tested = [{ path: 'a/x.component.ts', text: component() }, { path: 'a/x.component.spec.ts', text: '' }];
  assert.match(findViolations(tested, ['a/x.component.ts'])[0], /a maintenant un \.spec\.ts/);
  assert.match(findViolations([], ['a/gone.component.ts'])[0], /introuvable/);
});

test('le Dialog du CDK ne s\'importe que dans ModalService et le service de version', () => {
  const text = "import { Dialog, DialogRef } from '@angular/cdk/dialog';";
  assert.equal(findViolations([{ path: 'admin/feature/x.ts', text }], []).length, 1);
  assert.deepEqual(findViolations([{ path: 'ui/modal/modal.service.ts', text }, { path: 'core/version/version.service.ts', text }], []), []);
  assert.deepEqual(findViolations([{ path: 'a.ts', text: "import { DialogRef, DIALOG_DATA } from '@angular/cdk/dialog';" }], []), []);
});

test('un texte sous 12 px est refusé, sauf dans le graphique des temps ; 12 px et plus passent', () => {
  assert.equal(findViolations([{ path: 'a/x.html', text: '<span class="text-[11px]">a</span>' }], []).length, 1);
  assert.equal(findViolations([{ path: 'a/x.html', text: '<span style="font-size:10px">a</span>' }], []).length, 1);
  assert.equal(findViolations([{ path: 'a/x.html', text: '<span class="text-[9.5px]">a</span>' }], []).length, 1);
  assert.deepEqual(findViolations([{ path: 'a/x.html', text: '<span class="text-xs text-[12px] text-[13px]" style="font-size:12px">a</span>' }], []), []);
  const chart = { path: 'gameplay/ui/guess-time-chart/guess-time-chart.component.ts', text: component('class="text-[10px]"') };
  assert.deepEqual(findViolations([chart, { path: chart.path.replace('.ts', '.spec.ts'), text: '' }], []), []);
});
