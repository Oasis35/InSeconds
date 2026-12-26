import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { players } from '../../data-access/testing/fake-live-api';
import { LivePlayer, RiderChanges } from '../../domain/live-state';
import { LiveRidersComponent } from './live-riders.component';

function render(riders: readonly LivePlayer[], news: RiderChanges | null = null, answered: readonly LivePlayer[] = []): string {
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
    expect(render(players('Léa*', 'Tom*'))).toBe('live.riders.aboard');
    expect(render([])).toBe('live.riders.alone');
  });

  it('dit qui a répondu tant qu\'on cherche, après une arrivée', () => {
    expect(render(players('Léa*'), null, players('Léa*'))).toBe('live.riders.answeredOne');
    expect(render(players('Léa*'), { joined: players('Léa*'), left: [] }, players('Léa*'))).toBe('live.riders.joinedOne');
  });

  it('un rond par joueur : « Toi », plein pour qui a répondu, et le nombre de ceux qui ne tiennent pas', () => {
    const fixture = TestBed.createComponent(LiveRidersComponent);
    fixture.componentRef.setInput('riders', players('Ana', 'Bob', 'Cid', 'Dan', 'Eve', 'Fay', 'Gus*'));
    fixture.componentRef.setInput('answered', players('Bob'));
    fixture.componentRef.setInput('you', 'searching');
    fixture.detectChanges();
    const avatars = [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('app-live-avatar')];
    expect(avatars.map(a => a.textContent?.trim())).toEqual(['live.you', 'G', 'A', 'B', 'C', '+3']);
    expect(avatars.map(a => a.dataset['filled'])).toEqual(['false', 'false', 'false', 'true', 'false', 'false']);
  });

  it('avant de rejoindre : qui joue, et rien du tout quand il n\'y a personne', () => {
    const fixture = TestBed.createComponent(LiveRidersComponent);
    fixture.componentRef.setInput('idle', 'playing');
    fixture.componentRef.setInput('riders', players('Léa*', 'Tom*'));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('live.riders.playingMany');
    fixture.componentRef.setInput('riders', []);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent.trim()).toBe('');
  });

  it('annonce une arrivée avant un départ, au singulier ou au pluriel', () => {
    expect(render(players('Léa*'), { joined: players('Léa*'), left: players('Tom*') })).toBe('live.riders.joinedOne');
    expect(render([], { joined: [], left: players('Léa*', 'Tom*') })).toBe('live.riders.leftMany');
  });

  it('tant qu\'on cherche : les amis qui ont répondu par leur nom, tous les autres en nombre', () => {
    const fixture = TestBed.createComponent(LiveRidersComponent);
    const text = (id: string) => fixture.nativeElement.querySelector(`[data-testid="${id}"]`)?.textContent.trim();
    fixture.componentRef.setInput('riders', players('Léa*', 'Max', 'Zoé'));
    fixture.componentRef.setInput('answered', players('Max'));
    fixture.componentRef.setInput('answers', { count: 1, players: 4 });
    fixture.detectChanges();
    expect([text('live-riders'), text('live-answers'), text('live-riders-rest')]).toEqual(['', 'live.answersOne', undefined]);

    fixture.componentRef.setInput('answered', players('Léa*', 'Max'));
    fixture.componentRef.setInput('answers', { count: 2, players: 4 });
    fixture.detectChanges();
    expect([text('live-riders'), text('live-answers')]).toEqual(['live.riders.answeredOne', 'live.answersMany']);
  });

  it('au repos, les inconnus se comptent sous les amis', () => {
    const fixture = TestBed.createComponent(LiveRidersComponent);
    fixture.componentRef.setInput('riders', players('Léa*', 'Max', 'Zoé'));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="live-riders-rest"]').textContent.trim()).toBe('live.riders.restMany');
  });
});
