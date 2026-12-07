import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { CooldownTone } from '../../../domain/cooldown';
import { PreviewFilter, StatusFilter } from '../../../domain/pool-filters';
import { POOL_VIEW } from '../../../domain/pool-views';
import { PoolToolbarComponent } from './pool-toolbar.component';

type Inputs = Partial<{
  view: string; totalCount: number; availableCount: number; usedCount: number;
  disabledCount: number; missingPreviewCount: number; cooldownDays: number | null; cooldownTone: CooldownTone | null;
  addPanelOpen: boolean; hardestFirst: boolean; statusFilter: StatusFilter; previewFilter: PreviewFilter;
}>;

describe('PoolToolbarComponent', () => {
  function render(inputs: Inputs = {}) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(PoolToolbarComponent);
    const set = (name: string, value: unknown) => fixture.componentRef.setInput(name, value);
    set('view', inputs.view ?? POOL_VIEW);
    set('totalCount', inputs.totalCount ?? 120);
    set('availableCount', inputs.availableCount ?? 0);
    set('usedCount', inputs.usedCount ?? 0);
    set('disabledCount', inputs.disabledCount ?? 0);
    set('missingPreviewCount', inputs.missingPreviewCount ?? 0);
    set('cooldownDays', inputs.cooldownDays ?? null);
    set('cooldownTone', inputs.cooldownTone ?? null);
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

  describe('vue générale', () => {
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

    it('le décompte de la vue générale ne montre jamais le cooldown', () => {
      expect(render({ cooldownDays: 14, cooldownTone: 'high' }).byTestId('pool-cooldown')).toBeNull();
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

  describe('vue d\'un mode', () => {
    it('disponibles et utilisés à la place du total, sans bouton d\'ajout ni suppression groupée', () => {
      const { byTestId, buttonWith } = render({ view: 'daily', availableCount: 90, usedCount: 30 });

      const counts = byTestId('pool-counts')!.textContent!;
      expect(counts).toContain('admin.pool.availableCount');
      expect(counts).toContain('admin.pool.usedCount');
      expect(counts).not.toContain('admin.pool.totalCount');
      expect(buttonWith('admin.pool.add')).toBeUndefined();
      expect(buttonWith('admin.pool.delete')).toBeUndefined();
    });

    it('les extraits manquants ne se comptent que dans la vue générale', () => {
      expect(render({ view: 'daily', missingPreviewCount: 4 }).byTestId('pool-counts')!.textContent).not.toContain('admin.pool.missingPreviewCount');
    });

    it.each([['low', 'var(--color-fail)'], ['medium', 'var(--color-warn)'], ['high', 'var(--color-success)']] as const)(
      'le cooldown du jour est coloré selon son seuil (%s)', (tone, color) => {
        const cooldown = render({ view: 'daily', cooldownDays: 14, cooldownTone: tone }).byTestId('pool-cooldown')!;

        expect(cooldown.textContent).toContain('admin.pool.cooldown');
        expect(cooldown.style.color).toBe(color);
      });

    it('un cooldown non lu n\'affiche rien', () => {
      expect(render({ view: 'daily', cooldownDays: null }).byTestId('pool-cooldown')).toBeNull();
    });

    it('un cooldown de zéro jour s\'affiche (zéro n\'est pas « non lu »)', () => {
      expect(render({ view: 'daily', cooldownDays: 0, cooldownTone: 'low' }).byTestId('pool-cooldown')).not.toBeNull();
    });
  });

  describe('tri « Les moins trouvés »', () => {
    it('émet au clic, dans les deux vues', () => {
      const pool = render();
      pool.byTestId('sort-hardest')!.click();
      expect(pool.emitted.sortHardest).toHaveBeenCalledTimes(1);

      TestBed.resetTestingModule();
      const mode = render({ view: 'daily' });
      mode.byTestId('sort-hardest')!.click();
      expect(mode.emitted.sortHardest).toHaveBeenCalledTimes(1);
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

    it('vue d\'un mode : disponibles et utilisés sont des filtres de statut', () => {
      const { byTestId, emitted } = render({ view: 'daily', availableCount: 90, usedCount: 30 });

      byTestId('count-filter-available')!.click();
      byTestId('count-filter-used')!.click();

      expect(emitted.statusChange).toHaveBeenNthCalledWith(1, 'available');
      expect(emitted.statusChange).toHaveBeenNthCalledWith(2, 'used');
    });
  });
});
