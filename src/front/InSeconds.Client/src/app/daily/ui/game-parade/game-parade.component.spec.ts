import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { TrackResultRow } from '../../../gameplay/ui/track-results-list/track-results-list.component';
import { GameParadeComponent } from './game-parade.component';

const flag = globalThis.window as { __disableAnimations?: boolean };

const row = (position: number, score: number): TrackResultRow => ({
  position, artist: `Artiste ${position}`, title: `Titre ${position}`, coverUrl: null, artistCorrect: score > 0, titleCorrect: score > 0,
  listenedSeconds: 1, averageSecondsWhenCorrect: null, score, deezerTrackId: position, distribution: [], notFoundCount: 0,
});

describe('GameParadeComponent', () => {
  function render() {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(GameParadeComponent);
    fixture.componentRef.setInput('rows', [row(1, 1000), row(2, 0), row(3, 850)]);
    const events: string[] = [];
    fixture.componentInstance.landed.subscribe(() => events.push('landed'));
    fixture.componentInstance.closed.subscribe(() => events.push('closed'));
    fixture.detectChanges();
    return { fixture, events, host: fixture.nativeElement as HTMLElement };
  }

  afterEach(() => delete flag.__disableAnimations);

  it('une carte par morceau, avec ses points, cachée aux lecteurs d\'écran', () => {
    const { host, events } = render();

    expect([...host.querySelectorAll('[data-testid="parade-card"]')].map(card => card.textContent?.replace(/\s+/g, ' ').trim()))
      .toEqual(['Artiste 1Titre 1+1 000', 'Artiste 2Titre 2+0', 'Artiste 3Titre 3+850']);
    expect(host.getAttribute('aria-hidden')).toBe('true');
    expect(events).toEqual([]);
  });

  it.each([['un toucher', (host: HTMLElement) => host.click()], ['une touche', () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))]])(
    '%s passe à la fin : la page arrive tout de suite, puis le décor se retire, une seule fois', async (_, act) => {
      const { host, events } = render();

      act(host);
      act(host);

      expect(events).toEqual(['landed']);
      await vi.waitFor(() => expect(events).toEqual(['landed', 'closed']));
    });

  it('en mouvement réduit, tout est déjà fini', () => {
    flag.__disableAnimations = true;
    const { events } = render();

    expect(events).toEqual(['landed', 'closed']);
  });
});
