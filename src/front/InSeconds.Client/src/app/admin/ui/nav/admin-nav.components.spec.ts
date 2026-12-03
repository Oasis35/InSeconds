import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { ADMIN_DOMAINS } from '../../domain/admin-navigation';
import { AdminBottomNavComponent } from './admin-bottom-nav/admin-bottom-nav.component';
import { AdminRailComponent } from './admin-rail/admin-rail.component';
import { AdminSegmentsComponent } from './admin-segments/admin-segments.component';

function render<T>(component: new () => T, inputs: Record<string, unknown>) {
  TestBed.configureTestingModule({ providers: [provideRouter([]), provideTranslateService()] });
  const fixture = TestBed.createComponent(component);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  fixture.detectChanges();
  const links = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('a'));
  return { links, hrefs: links.map(a => a.getAttribute('href')), lit: links.filter(a => a.getAttribute('aria-current') === 'page').map(a => a.getAttribute('href')) };
}

describe('barre du bas de l\'admin', () => {
  it('trois domaines, celui qui est ouvert allumé', () => {
    const { hrefs, lit } = render(AdminBottomNavComponent, { active: 'contenu' });

    expect(hrefs).toEqual(['/admin/dashboard', '/admin/catalogue', '/admin/joueurs']);
    expect(lit).toEqual(['/admin/catalogue']);
  });

  it('aucun domaine allumé hors de la navigation', () => {
    expect(render(AdminBottomNavComponent, { active: null }).lit).toEqual([]);
  });
});

describe('contrôle segmenté de l\'admin', () => {
  const contenu = ADMIN_DOMAINS[1];

  it('les pages du domaine, la page ouverte allumée', () => {
    const { hrefs, lit } = render(AdminSegmentsComponent, { domain: contenu, page: 'themes', counts: { players: null, candidates: null } });

    expect(hrefs).toEqual(['/admin/a-valider', '/admin/catalogue', '/admin/themes', '/admin/sources?depuis=themes']);
    expect(lit).toEqual(['/admin/themes']);
  });

  it('le nombre de candidats à traiter s\'affiche quand il est connu et non nul', () => {
    const text = (candidates: number | null) => render(AdminSegmentsComponent, { domain: contenu, counts: { players: null, candidates } }).links[0].textContent;

    expect(text(12)).toContain('12');
    TestBed.resetTestingModule();
    expect(text(0)).not.toMatch(/\d/);
    TestBed.resetTestingModule();
    expect(text(null)).not.toMatch(/\d/);
  });
});

describe('bouton des Sources dans le contrôle segmenté', () => {
  const contenu = ADMIN_DOMAINS[1];
  const counts = { players: null, candidates: null };
  const tool = (inputs: Record<string, unknown>) => {
    const { links } = render(AdminSegmentsComponent, { domain: contenu, counts, ...inputs });
    return links.find(a => a.getAttribute('data-testid') === 'tool-sources')!;
  };

  it('vient après les segments, avec le segment d\'origine dans l\'adresse, et ne remplace aucun segment', () => {
    const link = tool({ page: 'themes' });

    expect(link.getAttribute('href')).toBe('/admin/sources?depuis=themes');
  });

  it('les autres domaines n\'ont pas de bouton', () => {
    const { links } = render(AdminSegmentsComponent, { domain: ADMIN_DOMAINS[2], counts });

    expect(links.some(a => a.getAttribute('data-testid') === 'tool-sources')).toBe(false);
  });

  it('allumé sur les Sources, avec ses segments éteints', () => {
    const { links, lit } = render(AdminSegmentsComponent, { domain: contenu, page: 'sources', counts });

    expect(lit).toEqual(['/admin/sources']);
    expect(links[0].getAttribute('aria-current')).toBeNull();
  });
});

describe('rail de l\'admin', () => {
  it('le logo puis les pages des trois domaines, la page ouverte allumée', () => {
    const { hrefs, lit } = render(AdminRailComponent, { activeDomain: 'communaute', page: 'groupes', counts: { players: 12, candidates: null } });

    expect(hrefs).toEqual(['/', '/admin/dashboard', '/admin/audience', '/admin/jeu', '/admin/systeme', '/admin/sources', '/admin/a-valider', '/admin/catalogue', '/admin/themes', '/admin/joueurs', '/admin/groupes']);
    expect(lit).toEqual(['/admin/groupes']);
  });

  it('l\'entrée Système porte la pastille de l\'état : verte, ou rouge avec le nombre d\'alertes ; rien tant que l\'état n\'est pas lu', () => {
    const status = (systemAlerts: number | null) => {
      const { links } = render(AdminRailComponent, { counts: { players: null, candidates: null }, systemAlerts });
      const found = links.find(a => a.getAttribute('href') === '/admin/systeme')?.querySelector<HTMLElement>('[data-testid="rail-system-status"]') ?? null;
      return found ? { color: found.style.color, text: found.textContent ?? '' } : null;
    };

    expect(status(null)).toBeNull();
    TestBed.resetTestingModule();
    const calm = status(0);
    TestBed.resetTestingModule();
    const alarmed = status(3);

    expect(calm?.color).toBe('var(--color-success)');
    expect(calm?.text).not.toMatch(/\d/);
    expect(alarmed?.color).toBe('var(--text-error)');
    expect(alarmed?.text).toContain('3');
    expect(calm?.text).toContain('admin.system.statusOk');
    expect(alarmed?.text).toContain('admin.system.statusAlerts');
  });

  it('l\'effectif des joueurs est à côté de leur libellé', () => {
    const { links } = render(AdminRailComponent, { counts: { players: 12, candidates: null } });

    expect(links.find(a => a.getAttribute('href') === '/admin/joueurs')?.textContent).toContain('12');
  });
});
