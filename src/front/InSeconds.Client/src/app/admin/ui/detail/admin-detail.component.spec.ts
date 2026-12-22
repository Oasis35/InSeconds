import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { AdminDetailComponent } from './admin-detail.component';

@Component({
  imports: [AdminDetailComponent],
  template: `
    <button type="button" data-testid="opener">ouvrir</button>
    <app-admin-detail heading="Eminem" [modal]="modal()" [inline]="inline()" [contentKey]="key()" (closed)="closed()">
      <button type="button" data-testid="inside">dedans</button>
    </app-admin-detail>
  `,
})
class HostComponent {
  readonly modal = signal(false);
  readonly inline = signal(false);
  readonly key = signal(1);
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
    host.modal.set(true);
    fixture.detectChanges();

    expect(sheet().getAttribute('role')).toBe('dialog');
    expect(sheet().getAttribute('aria-modal')).toBe('true');
  });

  it('PC : un panneau à côté de la liste (complementary, pas de fenêtre modale)', () => {
    const { sheet } = render();

    expect(sheet().getAttribute('role')).toBe('complementary');
    expect(sheet().getAttribute('aria-modal')).toBeNull();
  });

  it('dans la page (inline) : une carte sans position fixe ni défilement propre', () => {
    const { host, fixture, sheet } = render();
    expect(sheet().className).toContain('fixed');

    host.inline.set(true);
    fixture.detectChanges();

    expect(sheet().className).not.toContain('fixed');
    expect(sheet().innerHTML).not.toContain('overflow-y-auto');
    expect(sheet().getAttribute('role')).toBe('complementary');
  });

  it('dans la page : un autre élément ramène la carte sortie par le haut de l\'écran', async () => {
    const { host, fixture, sheet } = render();
    host.inline.set(true);
    await fixture.whenStable();
    vi.spyOn(sheet(), 'getBoundingClientRect').mockReturnValue({ top: -200 } as DOMRect);
    const scroll = vi.spyOn(sheet(), 'scrollIntoView').mockImplementation(() => undefined);

    host.key.set(2);
    await fixture.whenStable();

    expect(scroll).toHaveBeenCalledWith({ block: 'start' });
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
