import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { AdminDetailComponent, AdminDetailMode } from './admin-detail.component';

@Component({
  imports: [AdminDetailComponent],
  template: `
    <button type="button" data-testid="opener">ouvrir</button>
    <app-admin-detail heading="Eminem" [mode]="mode()" (closed)="closed()">
      <button type="button" data-testid="inside">dedans</button>
    </app-admin-detail>
  `,
})
class HostComponent {
  readonly mode = signal<AdminDetailMode>('panel');
  readonly closed = vi.fn();
}

describe('AdminDetailComponent', () => {
  function render() {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const sheet = () => element.querySelector<HTMLElement>('[data-testid="admin-detail"]')!;
    return { fixture, host: fixture.componentInstance, element, sheet };
  }

  it('montre le titre et le contenu projeté', () => {
    const { element } = render();

    expect(element.querySelector('[data-testid="admin-detail-title"]')?.textContent?.trim()).toBe('Eminem');
    expect(element.querySelector('[data-testid="inside"]')).not.toBeNull();
  });

  it('est relié à son titre pour les lecteurs d\'écran', () => {
    const { sheet, element } = render();

    const titleId = element.querySelector('[data-testid="admin-detail-title"]')!.id;
    expect(sheet().getAttribute('aria-labelledby')).toBe(titleId);
  });

  it('téléphone : se comporte en fenêtre (dialog, aria-modal)', () => {
    const { host, fixture, sheet } = render();
    host.mode.set('modal');
    fixture.detectChanges();

    expect(sheet().getAttribute('role')).toBe('dialog');
    expect(sheet().getAttribute('aria-modal')).toBe('true');
  });

  it.each(['panel', 'modal'] as const)('une feuille fixe (%s) commence sous le bandeau d\'environnement, qui cacherait son titre', mode => {
    const { host, fixture, sheet } = render();
    host.mode.set(mode);
    fixture.detectChanges();

    expect(sheet().classList).toContain('top-(--env-banner-h)');
  });

  it('PC : un panneau à côté de la liste (complementary, pas de fenêtre modale)', () => {
    const { sheet } = render();

    expect(sheet().getAttribute('role')).toBe('complementary');
    expect(sheet().getAttribute('aria-modal')).toBeNull();
  });

  it('se ferme par la croix, qui fait au moins 44 px, et par Échap', () => {
    const { element, host, sheet, fixture } = render();
    const close = element.querySelector<HTMLButtonElement>('[data-testid="admin-detail-close"]')!;

    expect(close.className).toContain('w-11');
    expect(close.className).toContain('h-11');
    close.click();
    sheet().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();

    expect(host.closed).toHaveBeenCalledTimes(2);
  });

  it('le focus entre dans la feuille à l\'ouverture', async () => {
    const { fixture, sheet } = render();
    await fixture.whenStable();

    expect(sheet().contains(document.activeElement)).toBe(true);
  });
});
