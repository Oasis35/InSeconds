import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { PreviewFilter, StatusFilter } from '../../../domain/pool-filters';
import { PoolToolbarComponent } from './pool-toolbar.component';

type Inputs = Partial<{
  totalCount: number; disabledCount: number; missingPreviewCount: number;
  addPanelOpen: boolean; hardestFirst: boolean; statusFilter: StatusFilter; previewFilter: PreviewFilter;
}>;

describe('PoolToolbarComponent', () => {
  function render(inputs: Inputs = {}) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(PoolToolbarComponent);
    const set = (name: string, value: unknown) => fixture.componentRef.setInput(name, value);
    set('totalCount', inputs.totalCount ?? 120);
    set('disabledCount', inputs.disabledCount ?? 0);
    set('missingPreviewCount', inputs.missingPreviewCount ?? 0);
    set('addPanelOpen', inputs.addPanelOpen ?? false);
    if (inputs.hardestFirst !== undefined) set('hardestFirst', inputs.hardestFirst);
    if (inputs.statusFilter !== undefined) set('statusFilter', inputs.statusFilter);
    if (inputs.previewFilter !== undefined) set('previewFilter', inputs.previewFilter);
    const emitted = {
      toggleAdd: vi.fn(), sortHardest: vi.fn(),
      statusChange: vi.fn(), previewChange: vi.fn(), showAll: vi.fn(),
    };
    const component = fixture.componentInstance;
    component.toggleAdd.subscribe(emitted.toggleAdd);
    component.sortHardest.subscribe(emitted.sortHardest);
    component.statusChange.subscribe(emitted.statusChange);
    component.previewChange.subscribe(emitted.previewChange);
    component.showAll.subscribe(emitted.showAll);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const byTestId = (id: string) => element.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`);
    const buttonWith = (key: string) => Array.from(element.querySelectorAll('button')).find(b => b.textContent?.includes(key));
    return { fixture, element, emitted, byTestId, buttonWith };
  }

  describe('barre du pool', () => {
    it('sans sélection : le décompte du pool, sans désactivés ni extraits manquants quand il n\'y en a pas', () => {
      const { byTestId, element } = render({ totalCount: 120 });

      const counts = byTestId('pool-counts')!.textContent!;
      expect(counts).toContain('admin.pool.totalCount');
      expect(counts).not.toContain('admin.pool.disabledCount');
      expect(counts).not.toContain('admin.pool.missingPreviewCount');
      expect(element.textContent).not.toContain('admin.pool.selected');
    });

    it('ajoute les désactivés et les extraits manquants quand il y en a', () => {
      const counts = render({ disabledCount: 3, missingPreviewCount: 5 }).byTestId('pool-counts')!.textContent!;

      expect(counts).toContain('admin.pool.disabledCount');
      expect(counts).toContain('admin.pool.missingPreviewCount');
    });

    it('le bouton d\'ajout ouvre ou ferme le panneau, et dit lequel des deux', () => {
      const closed = render({ addPanelOpen: false });
      expect(closed.buttonWith('admin.pool.add')).toBeDefined();
      closed.buttonWith('admin.pool.add')!.click();
      expect(closed.emitted.toggleAdd).toHaveBeenCalledTimes(1);

      TestBed.resetTestingModule();
      const open = render({ addPanelOpen: true });
      expect(open.buttonWith('admin.pool.close')).toBeDefined();
      expect(open.buttonWith('admin.pool.add')).toBeUndefined();
    });

    it('les actions groupées ne sont pas ici : une barre contextuelle les porte', () => {
      const { element } = render();

      expect(element.querySelector('[data-testid="recheck-selection"]')).toBeNull();
      expect(element.textContent).not.toContain('admin.pool.delete');
    });
  });

  describe('tri « Les moins trouvés »', () => {
    it('émet au clic', () => {
      const pool = render();
      pool.byTestId('sort-hardest')!.click();
      expect(pool.emitted.sortHardest).toHaveBeenCalledTimes(1);
    });

    it('dit s\'il est en cours : état pressé et flèche', () => {
      const off = render({ hardestFirst: false }).byTestId('sort-hardest')!;
      expect(off.getAttribute('aria-pressed')).toBe('false');
      expect(off.textContent).not.toContain('▲');

      TestBed.resetTestingModule();
      const on = render({ hardestFirst: true }).byTestId('sort-hardest')!;
      expect(on.getAttribute('aria-pressed')).toBe('true');
      expect(on.textContent).toContain('▲');
    });
  });

  describe('compteurs filtres', () => {
    it('« tous » est marqué tant qu\'aucun filtre de compteur n\'est posé', () => {
      const { byTestId } = render({ disabledCount: 3, missingPreviewCount: 5 });

      expect(byTestId('count-filter-all')!.getAttribute('aria-pressed')).toBe('true');
      expect(byTestId('count-filter-disabled')!.getAttribute('aria-pressed')).toBe('false');
      expect(byTestId('count-filter-missing')!.getAttribute('aria-pressed')).toBe('false');
    });

    it('un clic sur « désactivés » ou « sans extrait » pose le filtre, un second le retire', () => {
      const idle = render({ disabledCount: 3, missingPreviewCount: 5 });
      idle.byTestId('count-filter-disabled')!.click();
      idle.byTestId('count-filter-missing')!.click();
      expect(idle.emitted.statusChange).toHaveBeenCalledWith('disabled');
      expect(idle.emitted.previewChange).toHaveBeenCalledWith('missing');

      TestBed.resetTestingModule();
      const active = render({ disabledCount: 3, missingPreviewCount: 5, statusFilter: 'disabled', previewFilter: 'missing' });
      active.byTestId('count-filter-disabled')!.click();
      active.byTestId('count-filter-missing')!.click();
      expect(active.byTestId('count-filter-disabled')!.getAttribute('aria-pressed')).toBe('true');
      expect(active.byTestId('count-filter-all')!.getAttribute('aria-pressed')).toBe('false');
      expect(active.emitted.statusChange).toHaveBeenCalledWith('all');
      expect(active.emitted.previewChange).toHaveBeenCalledWith('all');
    });

    it('« tous » défait les filtres des compteurs', () => {
      const { byTestId, emitted } = render({ statusFilter: 'disabled' });

      byTestId('count-filter-all')!.click();

      expect(emitted.showAll).toHaveBeenCalled();
    });

    it('un filtre actif garde son compteur affiché même à zéro, pour pouvoir le retirer', () => {
      expect(render({ disabledCount: 0, statusFilter: 'disabled' }).byTestId('count-filter-disabled')).not.toBeNull();
      TestBed.resetTestingModule();
      expect(render({ disabledCount: 0 }).byTestId('count-filter-disabled')).toBeNull();
    });
  });
});
