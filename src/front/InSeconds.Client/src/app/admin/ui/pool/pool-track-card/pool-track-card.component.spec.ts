import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { PoolTrack } from '../../../domain/pool-track';
import { poolTrack } from '../../../domain/testing/pool-track.fixture';
import { PoolTrackCardComponent } from './pool-track-card.component';

describe('PoolTrackCardComponent', () => {
  function render(track: PoolTrack, inputs: { view?: string; selected?: boolean; opened?: boolean; now?: Date } = {}) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(PoolTrackCardComponent);
    fixture.componentRef.setInput('track', track);
    fixture.componentRef.setInput('view', inputs.view ?? 'pool');
    fixture.componentRef.setInput('selected', inputs.selected ?? false);
    fixture.componentRef.setInput('opened', inputs.opened ?? false);
    if (inputs.now) fixture.componentRef.setInput('now', inputs.now);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const find = (testId: string) => element.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
    return { fixture, component: fixture.componentInstance, element, find };
  }

  it('montre l\'artiste, le titre et « Jamais joué » pour un morceau qui n\'a pas servi', () => {
    const { element, find } = render(poolTrack({ artist: 'Daft Punk', title: 'Get Lucky' }));

    expect(find('open-track')?.textContent).toContain('Daft Punk');
    expect(find('open-track')?.textContent).toContain('Get Lucky');
    expect(element.textContent).toContain('admin.pool.neverPlayed');
  });

  it('ouvre la feuille de détail au toucher du nom, et coche par la case, sans ouvrir', () => {
    const { component, find } = render(poolTrack({ id: 3 }));
    const open = vi.fn(), toggle = vi.fn();
    component.open.subscribe(open);
    component.toggleSelection.subscribe(toggle);

    find('card-select')!.click();
    expect(toggle).toHaveBeenCalledTimes(1);
    expect(open).not.toHaveBeenCalled();

    find('open-track')!.click();
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('la case à cocher fait 44 px : une étiquette de 44 px la porte', () => {
    const { find } = render(poolTrack());

    expect(find('card-select')!.closest('label')!.className).toContain('w-11');
    expect(find('card-select')!.closest('label')!.className).toContain('h-11');
    expect(find('open-track')!.className).toContain('min-h-11');
  });

  it('dit que l\'extrait manque, et depuis combien de jours', () => {
    const { find } = render(poolTrack({ preview: 'missing', previewMissingSince: '2026-11-14T00:00:00Z' }), { now: new Date('2026-11-24T12:00:00Z') });

    expect(find('card-preview-missing')?.textContent).toContain('admin.pool.previewMissing');
    expect(find('card-preview-missing')?.textContent).toContain('admin.pool.missingSince');
  });

  it('donne « artiste ou titre trouvé » avec son effectif, grisé sous un petit effectif', () => {
    const small = render(poolTrack({ usageCount: 1, answers: [3, 2] }));
    expect(small.find('card-found')?.textContent).toContain('67 %');
    expect(small.find('card-found')?.className).toContain('opacity-70');

    const large = render(poolTrack({ usageCount: 1, answers: [20, 15] }));
    expect(large.find('card-found')?.textContent).toContain('75 %');
    expect(large.find('card-found')?.className).not.toContain('opacity-70');
  });

  it('sans réponse, la ligne « trouvé » absente', () => {
    const { find } = render(poolTrack());
    expect(find('card-found')).toBeNull();
    expect(find('found-rate')).toBeNull();
  });

  it('la rangée d\'actions : écouter, modifier, supprimer, sans ouvrir la feuille', () => {
    const { component, find } = render(poolTrack({ id: 7 }));
    const open = vi.fn(), listen = vi.fn(), edit = vi.fn(), remove = vi.fn();
    component.open.subscribe(open);
    component.listen.subscribe(listen);
    component.edit.subscribe(edit);
    component.delete.subscribe(remove);

    find('listen-track')!.click();
    find('edit-track')!.click();
    find('delete-track')!.click();

    expect([listen, edit, remove].map(spy => spy.mock.calls.length)).toEqual([1, 1, 1]);
    expect(open).not.toHaveBeenCalled();
  });

  it('un morceau désactivé est atténué', () => {
    const { element } = render(poolTrack({ isDisabled: true }));

    expect(element.querySelector('.opacity-60')).not.toBeNull();
  });

  it('dans la vue d\'un mode : ni case à cocher ni statut, mais les dates de ce mode', () => {
    const { element, find } = render(poolTrack({ usageCount: 2, lastUsedDate: '2026-11-20' }), { view: 'daily' });

    expect(find('card-select')).toBeNull();
    expect(find('pool-status')).toBeNull();
    expect(element.textContent).toContain('2026-11-20');
  });

  it('marque la carte ouverte et la carte cochée', () => {
    expect(render(poolTrack(), { opened: true }).element.style.background).toContain('--bg-inactive');
    expect(render(poolTrack(), { selected: true }).element.style.background).toContain('--rgb-accent-3');
  });
});
