import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { AdminToolLinkComponent } from './admin-tool-link.component';

describe('AdminToolLinkComponent', () => {
  function render(inputs: Record<string, unknown>) {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideTranslateService()] });
    const fixture = TestBed.createComponent(AdminToolLinkComponent);
    fixture.componentRef.setInput('tool', { path: 'sources', label: 'admin.nav.sources' });
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { link: el.querySelector<HTMLAnchorElement>('[data-testid="tool-sources"]')!, dot: () => el.querySelector('[data-testid="tool-alert"]') };
  }

  it('est un lien icône de 44 px avec son libellé en aria-label et en infobulle, sans emoji ni texte visible', () => {
    const { link } = render({});

    expect(link.getAttribute('href')).toBe('/admin/sources');
    expect(link.getAttribute('aria-label')).toBe('admin.nav.sources');
    expect(link.getAttribute('title')).toBe('admin.nav.sources');
    expect(link.classList).toContain('size-11');
    expect(link.querySelector('svg')).not.toBeNull();
    expect((link.textContent ?? '').trim()).toBe('');
  });

  it('porte la page d\'origine dans ?depuis=, sauf sans origine ou sur l\'outil lui-même', () => {
    expect(render({ from: 'themes' }).link.getAttribute('href')).toBe('/admin/sources?depuis=themes');
    TestBed.resetTestingModule();
    expect(render({ from: null }).link.getAttribute('href')).toBe('/admin/sources');
    TestBed.resetTestingModule();
    expect(render({ from: 'sources' }).link.getAttribute('href')).toBe('/admin/sources');
  });

  it('allumé : aria-current ; sinon rien', () => {
    expect(render({ active: true }).link.getAttribute('aria-current')).toBe('page');
    TestBed.resetTestingModule();
    expect(render({}).link.getAttribute('aria-current')).toBeNull();
  });

  it('le point d\'alerte n\'est là que si une source demande un coup d\'œil, et le libellé le dit', () => {
    const calm = render({});
    expect(calm.dot()).toBeNull();
    TestBed.resetTestingModule();

    const alerted = render({ alert: true });
    expect(alerted.dot()).not.toBeNull();
    expect(alerted.link.getAttribute('aria-label')).toBe('admin.nav.sourcesAlert');
  });
});
