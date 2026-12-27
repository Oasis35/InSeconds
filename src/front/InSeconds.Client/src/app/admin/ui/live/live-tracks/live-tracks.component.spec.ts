import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { LiveTrackCount } from '../../../domain/admin-live';
import { LiveTracksComponent } from './live-tracks.component';

describe('LiveTracksComponent', () => {
  function render(tracks: LiveTrackCount[]) {
    TestBed.configureTestingModule({ imports: [LiveTracksComponent], providers: [provideTranslateService({ lang: 'fr' })] });
    const fixture = TestBed.createComponent(LiveTracksComponent);
    fixture.componentRef.setInput('titleKey', 'admin.live.mostMissed');
    fixture.componentRef.setInput('tracks', tracks);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('une ligne par morceau, dans l\'ordre reçu', () => {
    const rows = render([{ artist: 'Queen', title: 'Innuendo', count: 9, total: 10 }, { artist: 'Air', title: 'Run', count: 3, total: 5 }]).querySelectorAll('[data-testid="live-track"]');
    expect(Array.from(rows).map(r => Array.from(r.querySelectorAll('.truncate')).map(s => s.textContent))).toEqual([['Innuendo', 'Queen'], ['Run', 'Air']]);
  });

  it('aucun morceau : la liste le dit', () => {
    expect(render([]).querySelector('[data-testid="live-tracks-empty"]')).not.toBeNull();
  });
});
