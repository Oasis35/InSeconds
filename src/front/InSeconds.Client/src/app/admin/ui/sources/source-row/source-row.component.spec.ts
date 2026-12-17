import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { SourceRowComponent } from './source-row.component';

@Component({
  imports: [SourceRowComponent],
  template: `
    <app-source-row testId="r" [expandable]="expandable()" [(open)]="open">
      <span sourceName data-testid="name">Deezer</span>
      <span sourceState data-testid="state">Ouvert</span>
      <span sourceLast data-testid="last">lun. 15/12</span>
      <span sourceSetting data-testid="setting">70 par passage</span>
      <button sourceActions data-testid="action">Lancer</button>
      <p sourceStatus data-testid="status">Passage lancé</p>
      <p data-testid="inside">détail</p>
    </app-source-row>
  `,
})
class HostComponent {
  readonly open = signal(false);
  readonly expandable = signal(true);
}

describe('SourceRowComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  const el = (testId: string): HTMLElement => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [HostComponent], providers: [provideTranslateService()] }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
  });

  it('montre la source, son état, son dernier passage, son réglage, son action et son message, détail fermé', () => {
    for (const id of ['name', 'state', 'last', 'setting', 'action', 'status']) expect(el(id).textContent!.length).toBeGreaterThan(0);
    expect(el('r-toggle').getAttribute('aria-expanded')).toBe('false');
    expect(el('r-body').classList.contains('hidden')).toBe(true);
  });

  it('déplie et replie le détail au toucher', async () => {
    el('r-toggle').click();
    await fixture.whenStable();
    expect(fixture.componentInstance.open()).toBe(true);
    expect(el('r-toggle').getAttribute('aria-expanded')).toBe('true');
    expect(el('r-body').classList.contains('hidden')).toBe(false);

    el('r-toggle').click();
    await fixture.whenStable();
    expect(fixture.componentInstance.open()).toBe(false);
  });

  it('n\'a pas de bouton « Détail » quand il n\'y a rien à déplier', async () => {
    fixture.componentInstance.expandable.set(false);
    await fixture.whenStable();
    expect(el('r-toggle')).toBeNull();
  });
});
