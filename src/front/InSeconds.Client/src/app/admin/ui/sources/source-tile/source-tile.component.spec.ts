import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SourceTileComponent } from './source-tile.component';

@Component({
  imports: [SourceTileComponent],
  template: `<app-source-tile testId="t" heading="Rythme" summary="20 par semaine" [(open)]="open"><p data-testid="inside">contenu</p></app-source-tile>`,
})
class HostComponent {
  readonly open = signal(false);
}

describe('SourceTileComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  const el = (testId: string): HTMLElement => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [HostComponent] }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
  });

  it('arrive fermée, avec son résumé', () => {
    expect(el('t-toggle').getAttribute('aria-expanded')).toBe('false');
    expect(el('t-summary').textContent).toContain('20 par semaine');
    expect(el('t-body').classList.contains('hidden')).toBe(true);
  });

  it('se déplie et se replie au toucher', async () => {
    el('t-toggle').click();
    await fixture.whenStable();
    expect(fixture.componentInstance.open()).toBe(true);
    expect(el('t-toggle').getAttribute('aria-expanded')).toBe('true');
    expect(el('t-body').classList.contains('hidden')).toBe(false);

    el('t-toggle').click();
    await fixture.whenStable();
    expect(fixture.componentInstance.open()).toBe(false);
  });
});
