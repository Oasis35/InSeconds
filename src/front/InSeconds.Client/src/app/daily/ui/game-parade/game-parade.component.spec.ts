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

  afterEach(() => {
    vi.restoreAllMocks();
    delete flag.__disableAnimations;
  });

  it('une carte par morceau, avec ses points, cachée aux lecteurs d\'écran', () => {
    const { host, events } = render();

    expect([...host.querySelectorAll('[data-testid="parade-card"]')].map(card => card.textContent?.replace(/\s+/g, ' ').trim()))
      .toEqual(['Artiste 1Titre 1+1 000', 'Artiste 2Titre 2+0', 'Artiste 3Titre 3+850']);
    expect(host.getAttribute('aria-hidden')).toBe('true');
    expect(events).toEqual([]);
  });

  it.each([['un toucher', (host: HTMLElement) => host.click()], ['une touche', () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))]])(
    '%s passe à la fin (sauf dans le premier instant) : la page arrive tout de suite, puis le décor se retire, une seule fois', async (_, act) => {
      const { host, events, fixture } = render();
      act(host);
      expect(events).toEqual([]);

      vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 400);
      act(host);
      act(host);
      fixture.detectChanges();
      expect(host.classList).toContain('pointer-events-none');

      expect(events).toEqual(['landed']);
      await vi.waitFor(() => expect(events).toEqual(['landed', 'closed']));
    });

  it('une touche restée enfoncée depuis la manche ne passe rien', () => {
    const { events } = render();
    vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 400);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true }));
    expect(events).toEqual([]);
  });

  it('défile sur le fond de l\'accueil, grille comprise', () => {
    const { host } = render();
    expect(host.classList).toContain('da-bg--flat');
    expect(host.querySelector('app-decor-background')).not.toBeNull();
  });

  it('ne saute pas quand la barre du bas revient pendant le fondu', () => {
    const { host } = render();
    document.documentElement.classList.add('has-bottom-bar');
    try {
      expect(getComputedStyle(host).paddingBottom).toBe('0px');
    } finally {
      document.documentElement.classList.remove('has-bottom-bar');
    }
  });

  it('en mouvement réduit, tout est déjà fini', () => {
    flag.__disableAnimations = true;
    const { events } = render();

    expect(events).toEqual(['landed', 'closed']);
  });
});
