import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { DayKpis } from '../../../domain/dashboard';
import { DashboardKpisComponent } from './dashboard-kpis.component';

const kpis = (overrides: Partial<DayKpis> = {}): DayKpis => ({
  day: '2026-11-20', completedCount: 40, abandonedCount: 3, expiredCount: 0, pendingCount: 0, totalSessions: 45, completionRate: 89,
  medianScore: 2410, newPlayersCount: 7, accountsCreatedCount: 1, firstTimeFinishersCount: 6, arrivals: [], ...overrides,
});

describe('DashboardKpisComponent', () => {
  function render(value: DayKpis | null, inputs: Partial<{ openByDefault: boolean; frozen: boolean; computedAt: string | null }> = {}) {
    TestBed.resetTestingModule(); // un test peut afficher plusieurs jours : chaque rendu repart d'un module neuf
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(DashboardKpisComponent);
    fixture.componentRef.setInput('kpis', value);
    for (const [name, input] of Object.entries(inputs)) fixture.componentRef.setInput(name, input);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const byTestId = (id: string) => element.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    const click = (id: string) => { byTestId(id)!.click(); fixture.detectChanges(); };
    const text = (id: string) => byTestId(id)?.textContent?.replace(/\s+/g, ' ').trim();
    return { fixture, element, byTestId, click, text };
  }

  it('sans défi ce jour-là : le message à la place des chiffres', () => {
    const { element, byTestId } = render(null);

    expect(element.textContent).toContain('admin.dashboard.noChallengeForDay');
    expect(byTestId('kpi-completed')).toBeNull();
    expect(byTestId('kpi-toggle')).toBeNull();
  });

  it('les trois tuiles : ont fini, nouveaux joueurs, score médian', () => {
    const { byTestId } = render(kpis({ completedCount: 40, newPlayersCount: 7, medianScore: 2410 }));
    // Le nombre est le premier paragraphe de la tuile, son libellé le second.
    const value = (id: string) => byTestId(id)!.querySelector('p')!.textContent!.trim();

    expect(value('kpi-completed')).toBe('40');
    expect(value('kpi-new')).toBe('7');
    expect(value('kpi-median')).toMatch(/^2\D?410$/);
  });

  it('sans score médian (personne n\'a fini), un trait', () => {
    expect(render(kpis({ completedCount: 0, medianScore: null })).text('kpi-median')).toContain('-');
  });

  describe('volet « Détail »', () => {
    it('replié d\'office sur téléphone, déplié et replié au clic', () => {
      const { byTestId, click } = render(kpis(), { openByDefault: false });

      expect(byTestId('kpi-details')).toBeNull();
      expect(byTestId('kpi-toggle')!.getAttribute('aria-expanded')).toBe('false');
      click('kpi-toggle');
      expect(byTestId('kpi-details')).not.toBeNull();
      click('kpi-toggle');
      expect(byTestId('kpi-details')).toBeNull();
    });

    it('déplié d\'office sur PC, avec l\'entonnoir des parties', () => {
      const { byTestId, text } = render(kpis({ completedCount: 40, abandonedCount: 3, expiredCount: 2 }), { openByDefault: true });

      expect(byTestId('kpi-details')).not.toBeNull();
      expect(text('funnel-started')).toBe('45');
    });

    it('un seul compte créé se dit au singulier', () => {
      expect(render(kpis({ accountsCreatedCount: 1 }), { openByDefault: true }).text('kpi-details')).toMatch(/admin\.dashboard\.accountCreated(?!s)/);
      expect(render(kpis({ accountsCreatedCount: 4 }), { openByDefault: true }).text('kpi-details')).toMatch(/admin\.dashboard\.accountsCreated/);
    });

    it('les arrivées par source ne s\'affichent que s\'il y en a, une source connue par sa clé, une inconnue telle quelle', () => {
      expect(render(kpis({ arrivals: [] }), { openByDefault: true }).byTestId('kpi-arrivals')).toBeNull();

      const arrivals = render(kpis({ arrivals: [{ source: 'direct', count: 12 }, { source: 'blog-inconnu', count: 3 }] }), { openByDefault: true }).text('kpi-arrivals')!;
      expect(arrivals).toContain('12');
      expect(arrivals).toContain('admin.sources.direct');
      expect(arrivals).toContain('blog-inconnu');
    });

    it('habitués et nouveaux parmi ceux qui ont fini : les habitués sont les autres que les premières parties', () => {
      const loyalty = render(kpis({ completedCount: 40, firstTimeFinishersCount: 6 }), { openByDefault: true }).text('kpi-loyalty')!;

      expect(loyalty).toContain('34');
      expect(loyalty).toContain('6');
      expect(loyalty).toContain('admin.dashboard.newcomers');
    });

    it('un seul nouveau se dit au singulier, et personne n\'ayant fini : pas de ligne', () => {
      const one = render(kpis({ firstTimeFinishersCount: 1 }), { openByDefault: true }).text('kpi-loyalty')!;
      expect(one).toMatch(/admin\.dashboard\.newcomer\b/);
      expect(one).not.toContain('admin.dashboard.newcomers');
      expect(render(kpis({ completedCount: 0, firstTimeFinishersCount: 0 }), { openByDefault: true }).byTestId('kpi-loyalty')).toBeNull();
    });

    it('dit d\'où viennent les chiffres : en direct, figés à une date, ou figés sans date connue', () => {
      expect(render(kpis(), { openByDefault: true }).text('kpi-frozen')).toContain('admin.dashboard.live');

      const known = render(kpis(), { openByDefault: true, frozen: true, computedAt: '2026-11-22T01:05:00Z' }).text('kpi-frozen')!;
      expect(known).toContain('admin.dashboard.frozenAt');

      const unknown = render(kpis(), { openByDefault: true, frozen: true, computedAt: null }).text('kpi-frozen')!;
      expect(unknown).toContain('admin.dashboard.frozen');
      expect(unknown).not.toContain('admin.dashboard.frozenAt');
    });
  });
});
