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
  assert.deepEqual(findViolations(files, []), ['a/x.component.ts : composant sans ChangeDetectionStrategy.OnPush']);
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

test('le Dialog du CDK ne s\'injecte que dans ModalService et le service de version', () => {
  const text = "private readonly dialog = inject(Dialog);";
  assert.equal(findViolations([{ path: 'admin/feature/x.ts', text }], []).length, 1);
  assert.deepEqual(findViolations([{ path: 'ui/modal/modal.service.ts', text }, { path: 'core/version/version.service.ts', text }], []), []);
  assert.deepEqual(findViolations([{ path: 'a.ts', text: 'inject<DialogRef<boolean>>(DialogRef)' }], []), []);
});
