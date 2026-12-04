import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { ForcedTracks } from '../../../domain/forced-tracks';
import { poolTrack } from '../../../domain/testing/pool-track.fixture';
import { PoolForcedTracksComponent } from './pool-forced-tracks.component';

describe('PoolForcedTracksComponent', () => {
  const BASE: ForcedTracks = { date: '2026-12-05', required: 5, generated: false, trackIds: [1, 2], replacedToday: 0 };
  const TRACKS = [poolTrack({ id: 1, artist: 'Oasis', title: 'Wonderwall' }), poolTrack({ id: 2, artist: 'Queen', title: 'Radio Ga Ga' })];

  function render(forced: ForcedTracks | null) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(PoolForcedTracksComponent);
    fixture.componentRef.setInput('forced', forced);
    fixture.componentRef.setInput('tracks', TRACKS);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    return { fixture, component: fixture.componentInstance, element };
  }

  it('liste les morceaux imposés par leur nom', () => {
    const { element } = render(BASE);

    expect(Array.from(element.querySelectorAll('[data-testid="forced-item"]')).map(li => li.textContent)).toEqual([
      expect.stringContaining('Oasis'), expect.stringContaining('Queen'),
    ]);
  });

  it('émet le retrait d\'un morceau, ou de tous', () => {
    const { component, element } = render(BASE);
    const remove = vi.fn(), clear = vi.fn();
    component.remove.subscribe(remove);
    component.clear.subscribe(clear);

    element.querySelectorAll<HTMLButtonElement>('[data-testid="forced-remove"]')[1].click();
    element.querySelector<HTMLButtonElement>('[data-testid="forced-clear"]')!.click();

    expect(remove).toHaveBeenCalledWith(2);
    expect(clear).toHaveBeenCalledTimes(1);
  });

  it('muet sans imposé, tant que l\'état n\'est pas lu, ou une fois demain tiré', () => {
    expect(render({ ...BASE, trackIds: [] }).element.querySelector('[data-testid="forced-tracks"]')).toBeNull();
    TestBed.resetTestingModule();
    expect(render(null).element.querySelector('[data-testid="forced-tracks"]')).toBeNull();
    TestBed.resetTestingModule();
    expect(render({ ...BASE, generated: true }).element.querySelector('[data-testid="forced-tracks"]')).toBeNull();
  });

  it('dit qu\'un imposé d\'aujourd\'hui a été remplacé par le tirage', () => {
    const { element } = render({ ...BASE, trackIds: [], replacedToday: 1 });

    expect(element.querySelector('[data-testid="forced-replaced"]')?.textContent).toContain('admin.pool.forced.replacedToday');
  });
});
