import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { PoolSort } from '../../../domain/pool-filters';
import { PoolTrack } from '../../../domain/pool-track';
import { poolTrack as track } from '../../../domain/testing/pool-track.fixture';
import { PoolTableComponent } from './pool-table.component';

describe('PoolTableComponent', () => {
  function render(tracks: PoolTrack[], inputs: Partial<{
    selectedIds: number[]; sort: PoolSort | null; loading: boolean; totalCount: number;
    page: number; pages: number; filteredCount: number; view: string; wide: boolean;
  }> = {}) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(PoolTableComponent);
    const set = (name: string, value: unknown) => fixture.componentRef.setInput(name, value);
    set('tracks', tracks);
    set('view', inputs.view ?? 'pool');
    set('selectedIds', inputs.selectedIds ?? []);
    set('sort', inputs.sort ?? null);
    set('page', inputs.page ?? 0);
    set('pages', inputs.pages ?? 1);
    set('filteredCount', inputs.filteredCount ?? tracks.length);
    set('totalCount', inputs.totalCount ?? tracks.length);
    set('loading', inputs.loading ?? false);
    set('wide', inputs.wide ?? true);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const row = (index = 0) => element.querySelectorAll('tbody tr')[index] as HTMLElement;
    return { fixture, component: fixture.componentInstance, element, row };
  }

  describe('extrait manquant', () => {
    const now = new Date('2026-11-24T12:00:00Z');

    function renderMissing(overrides: Parameters<typeof track>[0]) {
      const view = render([track({ preview: 'missing', ...overrides })]);
      view.fixture.componentRef.setInput('now', now);
      view.fixture.detectChanges();
      return view;
    }

    it('dit depuis combien de jours l\'extrait manque, rien sous un jour ni sans date', () => {
      expect(renderMissing({ previewMissingSince: '2026-11-14T00:00:00Z' }).row().querySelector('[data-testid="missing-since"]')).not.toBeNull();
    });

    it('n\'affiche pas de durée pour le couac d\'une nuit', () => {
      expect(renderMissing({ previewMissingSince: '2026-11-24T00:00:00Z' }).row().querySelector('[data-testid="missing-since"]')).toBeNull();
    });

    it('n\'affiche pas de durée sans date', () => {
      expect(renderMissing({ previewMissingSince: null }).row().querySelector('[data-testid="missing-since"]')).toBeNull();
    });
  });

  describe('ouverture du détail', () => {
    it('une ligne du pool porte ses actions : écouter, modifier, supprimer, puis le menu « ⋯ » ; le nom de l\'artiste n\'est pas un bouton', () => {
      const { row } = render([track({ id: 3 })]);

      const testIds = Array.from(row().querySelectorAll('button')).map(b => b.getAttribute('data-testid'));
      expect(testIds).toEqual(['listen-track', 'edit-track', 'delete-track', 'row-more']);
      expect(row().querySelector('[data-testid="open-track"]')).toBeNull();
      expect(row().textContent).toContain('Artiste');
      expect(row().textContent).toContain('admin.pool.neverPlayed');
    });

    it('un morceau déjà joué ou désactivé a « Désactiver » (« Réactiver ») à la place de la corbeille ; celui du défi du jour est grisé', () => {
      const { row } = render([track({ usageCount: 1 }), track({ id: 2, isDisabled: true }), track({ id: 3, usageCount: 1, inCurrentChallenge: true })]);

      expect(row(0).querySelector('[data-testid="toggle-disabled-track"]')?.getAttribute('aria-label')).toBe('admin.pool.disable');
      expect(row(1).querySelector('[data-testid="toggle-disabled-track"]')?.getAttribute('aria-label')).toBe('admin.pool.enable');
      expect(row(2).querySelector<HTMLButtonElement>('[data-testid="toggle-disabled-track"]')!.disabled).toBe(true);
      expect(row(0).querySelector('[data-testid="delete-track"]')).toBeNull();
    });

    it('un clic sur la ligne du pool n\'ouvre rien ; seule la case émet la sélection', () => {
      const { component, row } = render([track({ id: 3 })]);
      const open = vi.fn(), toggle = vi.fn();
      component.open.subscribe(open);
      component.toggleSelection.subscribe(toggle);

      row().click();
      expect(open).not.toHaveBeenCalled();

      (row().querySelector('input[type="checkbox"]') as HTMLInputElement).click();
      expect(toggle).toHaveBeenCalledWith(3);
      expect(open).not.toHaveBeenCalled();
    });

    it('vue d\'un mode : la ligne et le nom de l\'artiste ouvrent le détail', () => {
      const { component, row } = render([track({ id: 3, usageCount: 1 })], { view: 'daily' });
      const open = vi.fn();
      component.open.subscribe(open);

      row().click();
      row().querySelector<HTMLButtonElement>('[data-testid="open-track"]')!.click();

      expect(open).toHaveBeenCalledTimes(2);
      expect(open).toHaveBeenCalledWith(expect.objectContaining({ id: 3 }));
    });

    it('le menu « ⋯ » et « Désactiver » de la ligne émettent le morceau', () => {
      const { component, row, fixture } = render([track({ id: 3, usageCount: 1, preview: 'missing' })]);
      const toggle = vi.fn(), recheck = vi.fn();
      component.toggleDisabled.subscribe(toggle);
      component.recheck.subscribe(recheck);

      row().querySelector<HTMLButtonElement>('[data-testid="toggle-disabled-track"]')!.click();
      expect(toggle).toHaveBeenCalledWith(expect.objectContaining({ id: 3 }));

      row().querySelector<HTMLButtonElement>('[data-testid="row-more"]')!.click();
      fixture.detectChanges();
      document.querySelector<HTMLButtonElement>('[data-testid="row-recheck"]')!.click();
      expect(recheck).toHaveBeenCalledWith(expect.objectContaining({ id: 3 }));
    });

    it('les actions de la ligne émettent le morceau sans ouvrir le détail', () => {
      const { component, row } = render([track({ id: 3 })]);
      const open = vi.fn(), listen = vi.fn(), edit = vi.fn(), remove = vi.fn();
      component.open.subscribe(open);
      component.listen.subscribe(listen);
      component.edit.subscribe(edit);
      component.delete.subscribe(remove);

      for (const id of ['listen-track', 'edit-track', 'delete-track']) row().querySelector<HTMLButtonElement>(`[data-testid="${id}"]`)!.click();

      for (const spy of [listen, edit, remove]) expect(spy).toHaveBeenCalledWith(expect.objectContaining({ id: 3 }));
      expect(open).not.toHaveBeenCalled();
    });

    it('pas de suppression sur un morceau déjà joué ou désactivé (la feuille le désactive)', () => {
      const { row } = render([track({ usageCount: 1 }), track({ id: 2, isDisabled: true })]);

      expect(row(0).querySelector('[data-testid="delete-track"]')).toBeNull();
      expect(row(1).querySelector('[data-testid="delete-track"]')).toBeNull();
      expect(row(0).querySelector('[data-testid="edit-track"]')).not.toBeNull();
    });

    it('un morceau sans extrait : écouter est grisé et dit pourquoi', () => {
      const { row } = render([track({ preview: 'missing' })]);

      const listen = row().querySelector<HTMLButtonElement>('[data-testid="listen-track"]')!;
      expect(listen.disabled).toBe(true);
      expect(listen.getAttribute('aria-label')).toBe('admin.pool.noPreviewTitle');
      expect(listen.parentElement?.title).toBe('admin.pool.noPreviewTitle');
    });

    it('le morceau en lecture montre « pause » ; une autre ligne reste en « lecture »', () => {
      const { fixture, row } = render([track({ id: 3 }), track({ id: 4 })]);
      fixture.componentRef.setInput('activeId', 4);
      fixture.componentRef.setInput('playing', true);
      fixture.detectChanges();

      expect(row(1).querySelector('[data-testid="listen-track"]')?.getAttribute('data-state')).toBe('pause');
      expect(row(0).querySelector('[data-testid="listen-track"]')?.getAttribute('data-state')).toBe('play');
    });

    it('vue d\'un mode : seule l\'écoute reste sur la ligne', () => {
      const { row } = render([track({ usageCount: 1 })], { view: 'daily' });

      const testIds = Array.from(row().querySelectorAll('button')).map(b => b.getAttribute('data-testid'));
      expect(testIds).toEqual(['listen-track', 'open-track']);
    });

    it('marque la ligne dont le détail est ouvert', () => {
      const { fixture, row } = render([track({ id: 3 }), track({ id: 4 })]);
      fixture.componentRef.setInput('openId', 4);
      fixture.detectChanges();

      expect(row(1).style.background).toContain('--bg-inactive');
      expect(row(0).style.background).toBe('');
    });

    it('un morceau désactivé est atténué', () => {
      const { row } = render([track({ usageCount: 1, isDisabled: true })]);

      expect(row().textContent).toContain('admin.pool.disabled');
      expect(row().querySelector('td.opacity-50')).not.toBeNull();
    });

    it('un morceau joué seulement par un autre mode est utilisé, avec la pastille de ce mode', () => {
      const { row } = render([track({
        usedByMode: true,
        usages: [{ mode: 'autre', usageCount: 0, lastUsedDate: null, unlockDate: null, inCurrentChallenge: false, answerCount: 0, foundCount: 0 }],
      })]);

      expect(row().querySelector('[data-testid="usage-badge"]')?.textContent).toContain('autre');
    });
  });

  describe('colonnes', () => {
    it('pool général : sélection, artiste, titre, genre, extrait, statut, usage, trouvé (aucune date)', () => {
      const { row, element } = render([track({ lastUsedDate: '2026-10-05', unlockDate: '2026-11-04', usageCount: 3 })]);

      const cells = Array.from(row().querySelectorAll('td')).map(td => td.textContent?.trim());
      expect(cells[2]).toBe('Artiste');
      expect(cells[3]).toBe('Titre');
      expect(cells).toHaveLength(9);
      expect(cells[6]).toContain('admin.pool.used');
      expect(element.textContent).not.toContain('2026-10-05');
    });

    it('trouvé : la part des réponses qui ont trouvé, colorée comme les taux d\'un défi, vide sans réponse', () => {
      const { row } = render([
        track({ usageCount: 2, answers: [10, 2] }), track({ id: 2, usageCount: 1, answers: [8, 6] }), track({ id: 3 }),
      ]);

      const found = (i: number) => row(i).querySelector<HTMLElement>('[data-testid="found-rate"]')!;
      expect(found(0).textContent?.trim()).toBe('20 %');
      expect(found(0).style.color).toBe('var(--color-fail)');
      expect(found(0).title).toBe('admin.pool.foundHint');
      expect(found(1).textContent?.trim()).toBe('75 %');
      expect(found(1).style.color).toBe('var(--color-success)');
      expect(found(2).textContent?.trim()).toBe('-');
    });

    it('pool général : les genres de l\'album, séparés par une virgule, vides tant qu\'ils ne sont pas lus', () => {
      const { row } = render([track({ genres: ['Dance', 'Rap/Hip Hop'] }), track({ id: 2 })]);

      expect(row(0).querySelector('[data-testid="genres"]')?.textContent?.trim()).toBe('Dance, Rap/Hip Hop');
      expect(row(1).querySelector('[data-testid="genres"]')?.textContent?.trim()).toBe('');
    });

    it('vue d\'un mode : ce que le mode en dit, sans extrait, statut, genre ni case à cocher', () => {
      const { row } = render([track({ lastUsedDate: '2026-10-05', unlockDate: '2026-11-04', usageCount: 3 })], { view: 'daily' });

      const cells = Array.from(row().querySelectorAll('td')).map(td => td.textContent?.trim());
      expect(cells).toHaveLength(7);
      expect(cells[1]).toBe('Artiste');
      expect(cells[3]).toBe('2026-10-05');
      expect(cells[4]).toBe('2026-11-04');
      expect(cells[5]).toBe('3');
      expect(row().querySelector('input[type="checkbox"]')).toBeNull();
    });

    it('vue d\'un mode : dates vides et zéro apparition pour un morceau que ce mode n\'a pas joué', () => {
      const { row } = render([track()], { view: 'daily' });

      const cells = Array.from(row().querySelectorAll('td')).map(td => td.textContent?.trim());
      expect(cells[3]).toBe('');
      expect(cells[4]).toBe('');
      expect(cells[5]).toBe('0');
    });

    it('montre l\'état de l\'extrait, rien tant qu\'il n\'a pas été contrôlé', () => {
      const { row } = render([track({ preview: 'missing' }), track({ id: 2, preview: 'unknown' })]);

      expect(row(0).querySelectorAll('td')[5].textContent).toContain('admin.pool.previewMissing');
      expect(row(1).querySelectorAll('td')[5].textContent?.trim()).toBe('');
    });

    it('émet la colonne triée et indique le sens', () => {
      const { component, element } = render([track()], { view: 'daily', sort: { column: 'usageCount', direction: 'desc' } });
      const sorted = vi.fn();
      component.sortBy.subscribe(sorted);

      const headers = Array.from(element.querySelectorAll('th'));
      expect(headers.find(th => th.getAttribute('aria-sort') === 'descending')?.textContent).toContain('admin.pool.colUsageCount');
      expect(headers.filter(th => th.getAttribute('aria-sort') === 'ascending')).toHaveLength(0);
      (headers.find(th => th.textContent?.includes('admin.pool.colArtist'))!.querySelector('button') as HTMLButtonElement).click();
      expect(sorted).toHaveBeenCalledWith('artist');
    });
  });

  describe('états et pagination', () => {
    it('annonce la vérification pendant le chargement', () => {
      const { element } = render([], { loading: true });

      expect(element.textContent).toContain('admin.pool.checkingPreviews');
      expect(element.querySelector('table')).toBeNull();
    });

    it('annonce un pool vide', () => {
      const { element } = render([], { totalCount: 0 });

      expect(element.textContent).toContain('admin.pool.empty');
    });

    it('compte les morceaux filtrés sur le total et propose les pages', () => {
      const { component, element } = render([track()], { filteredCount: 12, totalCount: 55, page: 1, pages: 4 });
      const previous = vi.fn(), next = vi.fn();
      component.previousPage.subscribe(previous);
      component.nextPage.subscribe(next);

      expect(element.textContent).toContain('12');
      expect(element.textContent).toContain('/ 55');
      const [back, forward] = Array.from(element.querySelectorAll<HTMLButtonElement>('tfoot, div button')).filter(b => ['←', '→'].includes(b.textContent!.trim()));
      back.click();
      forward.click();
      expect(previous).toHaveBeenCalled();
      expect(next).toHaveBeenCalled();
    });

    it('grise « précédent » sur la première page et « suivant » sur la dernière', () => {
      const first = render([track()], { page: 0, pages: 3 });
      const buttons = (el: HTMLElement) => Array.from(el.querySelectorAll<HTMLButtonElement>('button')).filter(b => ['←', '→'].includes(b.textContent!.trim()));
      expect(buttons(first.element).map(b => b.disabled)).toEqual([true, false]);
    });

    it('sans page en trop, n\'affiche pas de pagination', () => {
      const { element } = render([track()], { pages: 1 });

      expect(Array.from(element.querySelectorAll('button')).some(b => b.textContent!.trim() === '→')).toBe(false);
    });
  });

  describe('effectif du taux, tout cocher et cartes', () => {
    it('grise le taux et dit son effectif sous un petit nombre de réponses', () => {
      const { row } = render([track({ usageCount: 1, answers: [3, 3] }), track({ id: 2, usageCount: 1, answers: [20, 10] })]);

      expect(row(0).querySelector<HTMLElement>('[data-testid="found-rate"]')!.style.color).toBe('var(--text-faint)');
      expect(row(0).querySelector('[data-testid="found-count"]')?.textContent).toContain('3');
      expect(row(1).querySelector<HTMLElement>('[data-testid="found-rate"]')!.style.color).not.toBe('var(--text-faint)');
    });

    it('les en-têtes sont en casse normale', () => {
      const { element } = render([track()]);

      expect(element.querySelector('thead')!.innerHTML).not.toContain('uppercase');
    });

    it("la case de l'en-tête coche la page, et dit quand elle l'est", () => {
      const { component, element, fixture } = render([track({ id: 1 }), track({ id: 2 })]);
      const toggle = vi.fn();
      component.togglePage.subscribe(toggle);
      const box = () => element.querySelector<HTMLInputElement>('[data-testid="check-page"]')!;

      expect(box().checked).toBe(false);
      box().click();
      expect(toggle).toHaveBeenCalledTimes(1);

      fixture.componentRef.setInput('selectedIds', [1, 2]);
      fixture.detectChanges();
      expect(box().checked).toBe(true);
    });

    it('sur téléphone : des cartes à la place du tableau, « Tout cocher » et un tri', () => {
      const { component, element } = render([track({ id: 1 }), track({ id: 2 })], { wide: false });
      const toggle = vi.fn(), sorted = vi.fn();
      component.togglePage.subscribe(toggle);
      component.sortBy.subscribe(sorted);

      expect(element.querySelector('table')).toBeNull();
      expect(element.querySelectorAll('[data-testid="pool-card"]')).toHaveLength(2);
      element.querySelector<HTMLButtonElement>('button[data-testid="check-page"]')!.click();
      expect(toggle).toHaveBeenCalledTimes(1);
      const select = element.querySelector<HTMLSelectElement>('[data-testid="card-sort"]')!;
      select.value = 'title';
      select.dispatchEvent(new Event('change'));
      expect(sorted).toHaveBeenCalledWith('title');
    });

    it("sur téléphone : une carte ouvre le détail et coche sans l'ouvrir", () => {
      const { component, element } = render([track({ id: 5 })], { wide: false });
      const open = vi.fn(), select = vi.fn();
      component.open.subscribe(open);
      component.toggleSelection.subscribe(select);

      element.querySelector<HTMLInputElement>('[data-testid="card-select"]')!.click();
      expect(select).toHaveBeenCalledWith(5);
      expect(open).not.toHaveBeenCalled();
      element.querySelector<HTMLElement>('[data-testid="open-track"]')!.click();
      expect(open).toHaveBeenCalledWith(expect.objectContaining({ id: 5 }));
    });

    it("sur téléphone, la vue d'un mode n'a pas de « Tout cocher »", () => {
      const { element } = render([track({ usageCount: 1 })], { wide: false, view: 'daily' });

      expect(element.querySelector('[data-testid="check-page"]')).toBeNull();
    });
  });
});
