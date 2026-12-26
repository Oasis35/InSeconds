import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { RiderChanges } from '../../domain/live-state';
import { LiveRidersComponent } from './live-riders.component';

function render(riders: string[], news: RiderChanges | null = null, answered: string[] = []): string {
  const fixture = TestBed.createComponent(LiveRidersComponent);
  fixture.componentRef.setInput('riders', riders);
  fixture.componentRef.setInput('news', news);
  fixture.componentRef.setInput('answered', answered);
  fixture.detectChanges();
  return fixture.nativeElement.querySelector('[data-testid="live-riders"]').textContent.trim();
}

describe('LiveRidersComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
  });

  it('dit qui est à bord, ou que personne d\'autre n\'y est', () => {
    expect(render(['Léa', 'Tom'])).toBe('live.riders.aboard');
    expect(render([])).toBe('live.riders.alone');
  });

  it('dit qui a répondu tant qu\'on cherche, après une arrivée', () => {
    expect(render(['Léa'], null, ['Léa'])).toBe('live.riders.answeredOne');
    expect(render(['Léa'], { joined: ['Léa'], left: [] }, ['Léa'])).toBe('live.riders.joinedOne');
  });

  it('un rond par joueur : « Toi », plein pour qui a répondu, et le nombre de ceux qui ne tiennent pas', () => {
    const fixture = TestBed.createComponent(LiveRidersComponent);
    fixture.componentRef.setInput('riders', ['Ana', 'Bob', 'Cid', 'Dan', 'Eve', 'Fay', 'Gus']);
    fixture.componentRef.setInput('answered', ['Bob']);
    fixture.componentRef.setInput('you', 'searching');
    fixture.detectChanges();
    const avatars = [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('app-live-avatar')];
    expect(avatars.map(a => a.textContent?.trim())).toEqual(['live.you', 'A', 'B', 'C', 'D', '+3']);
    expect(avatars.map(a => a.dataset['filled'])).toEqual(['false', 'false', 'true', 'false', 'false', 'false']);
  });

  it('avant de rejoindre : qui joue, et rien du tout quand il n\'y a personne', () => {
    const fixture = TestBed.createComponent(LiveRidersComponent);
    fixture.componentRef.setInput('idle', 'playing');
    fixture.componentRef.setInput('riders', ['Léa', 'Tom']);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('live.riders.playingMany');
    fixture.componentRef.setInput('riders', []);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent.trim()).toBe('');
  });

  it('annonce une arrivée avant un départ, au singulier ou au pluriel', () => {
    expect(render(['Léa'], { joined: ['Léa'], left: ['Tom'] })).toBe('live.riders.joinedOne');
    expect(render([], { joined: [], left: ['Léa', 'Tom'] })).toBe('live.riders.leftMany');
  });
});
