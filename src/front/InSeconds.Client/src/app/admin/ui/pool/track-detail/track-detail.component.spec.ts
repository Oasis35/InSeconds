import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { PoolTrack } from '../../../domain/pool-track';
import { poolTrack as track } from '../../../domain/testing/pool-track.fixture';
import { TrackDetailComponent } from './track-detail.component';

describe('TrackDetailComponent', () => {
  function render(poolTrack: PoolTrack, inputs: Partial<{ view: string; rechecking: boolean; toggling: boolean; now: Date }> = {}) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(TrackDetailComponent);
    fixture.componentRef.setInput('track', poolTrack);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const button = (id: string) => element.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`);
    return { fixture, component: fixture.componentInstance, element, button };
  }

  describe('vue générale', () => {
    it('un morceau jamais utilisé s\'écoute, se corrige et se supprime, sans bouton de désactivation', () => {
      const { button, element } = render(track());

      expect(button('detail-listen')).not.toBeNull();
      expect(button('detail-edit')).not.toBeNull();
      expect(button('detail-delete')).not.toBeNull();
      expect(button('detail-toggle-disabled')).toBeNull();
      expect(button('detail-recheck')).toBeNull();
      expect(element.textContent).toContain('admin.pool.neverPlayed');
    });

    it('un morceau utilisé se désactive à la place de la suppression', () => {
      const { button, element } = render(track({ usageCount: 2 }));

      expect(button('detail-delete')).toBeNull();
      expect(button('detail-toggle-disabled')?.disabled).toBe(false);
      expect(button('detail-toggle-disabled')?.textContent).toContain('admin.pool.disable');
      expect(element.querySelector('[data-testid="detail-usage-badge"]')?.textContent).toContain('admin.pool.views.daily');
    });

    it('un morceau du défi du jour ne se désactive pas : bouton grisé et raison écrite', () => {
      const { button, element } = render(track({ usageCount: 1, inCurrentChallenge: true }));

      expect(button('detail-toggle-disabled')?.disabled).toBe(true);
      expect(element.querySelector('#detail-toggle-hint')?.textContent).toContain('admin.pool.disableTodayTitle');
    });

    it('un morceau désactivé se réactive, même dans le défi du jour', () => {
      const { button } = render(track({ usageCount: 1, isDisabled: true, inCurrentChallenge: true }));

      expect(button('detail-toggle-disabled')?.disabled).toBe(false);
      expect(button('detail-toggle-disabled')?.textContent).toContain('admin.pool.enable');
    });

    it('grise la désactivation pendant qu\'elle est envoyée', () => {
      expect(render(track({ usageCount: 1 }), { toggling: true }).button('detail-toggle-disabled')?.disabled).toBe(true);
    });

    it('un extrait manquant propose de revérifier (grisé pendant le contrôle) et de remplacer', () => {
      const idle = render(track({ preview: 'missing' }));
      expect(idle.button('detail-recheck')?.disabled).toBe(false);
      expect(idle.button('detail-replace')?.disabled).toBe(false);

      TestBed.resetTestingModule();
      expect(render(track({ preview: 'missing' }), { rechecking: true }).button('detail-recheck')?.disabled).toBe(true);

      TestBed.resetTestingModule();
      expect(render(track({ preview: 'available' })).button('detail-replace')).toBeNull();
    });

    it('remplacer est grisé pour le morceau du défi du jour, avec la raison écrite', () => {
      const { button, element } = render(track({ preview: 'missing', usageCount: 1, inCurrentChallenge: true }));

      expect(button('detail-replace')?.disabled).toBe(true);
      expect(element.querySelector('#detail-replace-hint')?.textContent).toContain('admin.pool.replaceTodayTitle');
    });

    it('dit depuis combien de jours l\'extrait manque, mais pas sous un jour', () => {
      const now = new Date('2026-11-24T12:00:00Z');
      const long = render(track({ preview: 'missing', previewMissingSince: '2026-11-14T00:00:00Z' }), { now });
      expect(long.element.querySelector('[data-testid="detail-preview-missing"]')?.textContent).toContain('admin.pool.missingSince');

      TestBed.resetTestingModule();
      const short = render(track({ preview: 'missing', previewMissingSince: '2026-11-24T00:00:00Z' }), { now });
      expect(short.element.querySelector('[data-testid="detail-preview-missing"]')?.textContent).not.toContain('admin.pool.missingSince');
    });

    it('montre genres et taux de réussite', () => {
      const { element } = render(track({ genres: ['Pop', 'Dance'], usageCount: 2, answers: [10, 8] }));

      expect(element.querySelector('[data-testid="detail-genres"]')?.textContent).toContain('Pop, Dance');
      expect(element.querySelector('[data-testid="detail-found-rate"]')?.textContent).toContain('80 %');
    });

    it('dit « artiste ou titre trouvé » avec son effectif, grisé sous un petit effectif', () => {
      const small = render(track({ usageCount: 1, answers: [3, 3] }));
      TestBed.resetTestingModule();
      const large = render(track({ usageCount: 1, answers: [20, 10] }));

      expect(small.element.querySelector<HTMLElement>('[data-testid="detail-found-rate"]')!.style.color).toBe('var(--text-faint)');
      expect(small.element.querySelector('[data-testid="detail-found-count"]')?.textContent).toContain('admin.pool.answersCount');
      expect(large.element.querySelector<HTMLElement>('[data-testid="detail-found-rate"]')!.style.color).not.toBe('var(--text-faint)');
    });

    it('chaque action émet le morceau', () => {
      const poolTrack = track({ id: 3, preview: 'missing' });
      const { component, button } = render(poolTrack);
      const calls = {
        listen: vi.fn(), edit: vi.fn(), recheck: vi.fn(), replace: vi.fn(), delete: vi.fn(),
      };
      component.listen.subscribe(calls.listen);
      component.edit.subscribe(calls.edit);
      component.recheck.subscribe(calls.recheck);
      component.replace.subscribe(calls.replace);
      component.delete.subscribe(calls.delete);

      for (const id of ['detail-listen', 'detail-edit', 'detail-recheck', 'detail-replace', 'detail-delete']) button(id)!.click();

      for (const call of Object.values(calls)) expect(call).toHaveBeenCalledWith(poolTrack);
    });

    it('la désactivation émet le morceau', () => {
      const poolTrack = track({ id: 4, usageCount: 1 });
      const { component, button } = render(poolTrack);
      const toggle = vi.fn();
      component.toggleDisabled.subscribe(toggle);

      button('detail-toggle-disabled')!.click();

      expect(toggle).toHaveBeenCalledWith(poolTrack);
    });
  });

  describe('vue d\'un mode', () => {
    it('lecture seule : écouter et ouvrir dans le pool, aucune action d\'écriture', () => {
      const { button } = render(track({ usageCount: 1 }), { view: 'daily' });

      expect(button('detail-listen')).not.toBeNull();
      expect(button('detail-open-in-pool')).not.toBeNull();
      for (const id of ['detail-edit', 'detail-delete', 'detail-toggle-disabled', 'detail-recheck', 'detail-replace']) expect(button(id)).toBeNull();
    });

    it('dit ce que le mode en a fait', () => {
      const { element } = render(track({ lastUsedDate: '2026-10-05', unlockDate: '2026-11-04', usageCount: 3 }), { view: 'daily' });

      expect(element.textContent).toContain('2026-10-05');
      expect(element.textContent).toContain('2026-11-04');
    });

    it('« ouvrir dans le pool » émet le morceau', () => {
      const poolTrack = track({ id: 7 });
      const { component, button } = render(poolTrack, { view: 'daily' });
      const open = vi.fn();
      component.openInPool.subscribe(open);

      button('detail-open-in-pool')!.click();

      expect(open).toHaveBeenCalledWith(poolTrack);
    });
  });
});
