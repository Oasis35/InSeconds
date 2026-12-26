import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { RiderChanges } from '../../domain/live-state';
import { LiveRidersComponent } from './live-riders.component';

function render(riders: string[], news: RiderChanges | null = null): string {
  const fixture = TestBed.createComponent(LiveRidersComponent);
  fixture.componentRef.setInput('riders', riders);
  fixture.componentRef.setInput('news', news);
  fixture.detectChanges();
  return fixture.nativeElement.textContent.trim();
}

describe('LiveRidersComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
  });

  it('dit qui est à bord, ou que personne d\'autre n\'y est', () => {
    expect(render(['Léa', 'Tom'])).toBe('live.riders.aboard');
    expect(render([])).toBe('live.riders.alone');
  });

  it('annonce une arrivée avant un départ, au singulier ou au pluriel', () => {
    expect(render(['Léa'], { joined: ['Léa'], left: ['Tom'] })).toBe('live.riders.joinedOne');
    expect(render([], { joined: [], left: ['Léa', 'Tom'] })).toBe('live.riders.leftMany');
  });
});
