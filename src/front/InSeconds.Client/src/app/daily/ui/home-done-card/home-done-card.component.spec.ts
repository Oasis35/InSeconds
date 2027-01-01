import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { TrackResultRow } from '../../../gameplay/ui/track-results-list/track-results-list.component';
import { STATS } from '../../data-access/testing/fake-daily-api';
import { EMPTY_STREAK } from '../../domain/streak';
import { HomeDoneCardComponent } from './home-done-card.component';

const row = (position: number, artistCorrect: boolean | null, titleCorrect: boolean | null): TrackResultRow => ({
  position, artist: 'A', title: 'T', coverUrl: null, artistCorrect, titleCorrect, listenedSeconds: 1,
  averageSecondsWhenCorrect: null, score: 0, deezerTrackId: 1, distribution: [], notFoundCount: 0,
});

describe('HomeDoneCardComponent', () => {
  function render(inputs: Record<string, unknown> = {}) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(HomeDoneCardComponent);
    fixture.componentRef.setInput('score', 2410);
    fixture.componentRef.setInput('rows', [row(1, true, true), row(2, true, false), row(3, false, false)]);
    fixture.componentRef.setInput('countdown', '06:12:40');
    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    return { fixture, element, q: (id: string) => element.querySelector(`[data-testid="${id}"]`) };
  }

  it('montre le score, le compte à rebours et une barre par morceau', () => {
    const { element, q } = render();
    expect(q('home-score')?.textContent).toMatch(/2\s410/);
    expect(q('countdown')?.textContent).toContain('06:12:40');
    expect(element.querySelectorAll('[data-testid="track-bar"]')).toHaveLength(3);
  });

  it('« Partager en story » sous le partage du texte, inactif tant que les stats du jour manquent', () => {
    const waiting = render();
    expect((waiting.q('share-story') as HTMLButtonElement).disabled).toBe(true);

    const { fixture, element, q } = render({ stats: STATS() });
    const asked = vi.fn();
    fixture.componentInstance.shareStory.subscribe(asked);
    const button = q('share-story') as HTMLButtonElement;
    expect(element.querySelector('app-share-button ~ [data-testid="share-story"]')).not.toBeNull();
    button.click();
    expect(asked).toHaveBeenCalled();
  });

  it('le score est sur son maximum, avec le mot du résultat', () => {
    const { q } = render({ maxScore: 5000, verdict: 'veryGood' });
    expect(q('home-score-max')?.textContent).toContain('gameplay.result.outOf');
    expect(q('home-verdict')?.textContent?.trim()).toBe('gameplay.result.verdict.veryGood');
  });

  it('sans maximum connu : ni « / max » ni mot', () => {
    const { q } = render();
    expect(q('home-score-max')).toBeNull();
    expect(q('home-verdict')).toBeNull();
  });

  it('carte repliée : « Ton score », la série et « Détail » sous les barres, ni égaliseur ni liste des morceaux', () => {
    const { element, q } = render({ streak: { ...EMPTY_STREAK, streak: 12, freezes: 2, maxFreezes: 2 }, linked: true });
    expect(element.querySelector('h2')?.textContent?.trim()).toBe('daily.result.yourScore');
    expect(element.querySelector('app-streak-pill')).not.toBeNull();
    expect(q('tracks-toggle')?.getAttribute('aria-expanded')).toBe('false');
    expect(element.querySelector('app-score-distribution-chart')).toBeNull();
    expect(element.querySelector('app-track-results-list')).toBeNull();
  });

  it('la série est sur la même ligne que « Détail », à sa droite, et reste là sans morceaux', () => {
    const streak = { ...EMPTY_STREAK, streak: 12, freezes: 2, maxFreezes: 2 };
    const { element, q } = render({ streak, linked: true });
    const line = q('home-done-summary')!;
    expect(q('tracks-toggle')?.parentElement).toBe(line);
    expect(element.querySelector('app-streak-pill')?.parentElement).toBe(line);

    const empty = render({ streak, linked: true, rows: [] });
    expect(empty.q('tracks-toggle')).toBeNull();
    expect(empty.element.querySelector('app-streak-pill')).not.toBeNull();
  });

  it('« Détail » déplie dans la carte les morceaux puis les scores du jour, et se referme', () => {
    const { fixture, element, q } = render({ stats: STATS() });
    (q('tracks-toggle') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(q('tracks-toggle')?.getAttribute('aria-expanded')).toBe('true');
    expect(element.querySelector('[data-testid="home-detail"] app-track-results-list')).not.toBeNull();
    expect(element.querySelector('[data-testid="home-day-scores"] app-score-distribution-chart')).not.toBeNull();

    (q('tracks-toggle') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(element.querySelector('app-track-results-list')).toBeNull();
  });

  it('sans stats du jour (échec, piège 41) : le détail ne montre que les morceaux', () => {
    const { fixture, element, q } = render({ stats: null });
    (q('tracks-toggle') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(element.querySelector('app-track-results-list')).not.toBeNull();
    expect(element.querySelector('app-score-distribution-chart')).toBeNull();
  });

  it('sans cadre : partage plein, en contour quand un autre mode passe devant', () => {
    const focus = render();
    expect(focus.q('home-done')?.classList).not.toContain('tube-amber');
    expect(focus.element.querySelector('app-share-button button')?.className).toContain('primary');
    const behind = render({ focus: false });
    expect(behind.element.querySelector('app-share-button button')?.className).not.toContain('--primary');
    expect(behind.element.querySelector('app-share-button button')?.className).toContain('accent');
  });

  it('sans moment fort, la phrase dit « mieux que X % »', () => {
    const { q } = render({ betterThanPercent: 58 });
    expect(q('score-better-than')?.textContent).toContain('58 %');
  });

  it('le partage part du bouton de la carte', () => {
    const { fixture, element } = render();
    const spy = vi.fn();
    fixture.componentInstance.share.subscribe(spy);
    (element.querySelector('app-share-button button') as HTMLButtonElement).click();
    expect(spy).toHaveBeenCalled();
  });

  it('sans score (statistiques en échec) : pas de partage', () => {
    const { element, q } = render({ score: null });
    expect(q('home-score')?.textContent).toContain('-');
    expect(element.querySelector('app-share-button')).toBeNull();
  });

  describe('la fête de la fin de partie', () => {
    const flag = globalThis.window as { __disableAnimations?: boolean };
    const streakOf = (streak: number, lastPlayedDate = '2027-01-01') => ({ ...EMPTY_STREAK, streak, lastPlayedDate });
    const burst = (element: HTMLElement) => element.querySelector('app-sparkle-burst');
    const pill = (element: HTMLElement) => element.querySelector('[data-testid="streak-pill"] span[aria-hidden="true"]')?.textContent;
    afterEach(() => delete flag.__disableAnimations);

    it('la flamme montre la série d\'hier, puis prend son jour de plus', async () => {
      const { fixture, element } = render({ today: '2027-01-01', celebrate: true, streak: streakOf(13) });
      expect(pill(element)).toBe('12');
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(pill(element)).toBe('13');
      }, { timeout: 3000 });
    });

    it.each([
      ['sans fête', { celebrate: false, streak: streakOf(13) }, '13'],
      ['premier jour de série', { today: '2027-01-01', celebrate: true, streak: streakOf(1) }, '1'],
      ['série pas encore relue', { today: '2027-01-01', celebrate: true, streak: streakOf(12, '2020-01-01') }, '12'],
    ])('%s : le vrai nombre tout de suite', (_, inputs, shown) => {
      expect(pill(render(inputs).element)).toBe(shown);
    });

    it('en mouvement réduit : le vrai nombre tout de suite', () => {
      flag.__disableAnimations = true;
      expect(pill(render({ today: '2027-01-01', celebrate: true, streak: streakOf(13) }).element)).toBe('13');
    });

    it('une gerbe pour un sans-faute ou un jalon de série, à la fin de la partie seulement', () => {
      const flawless = [row(1, true, true), row(2, true, true)];
      expect(burst(render({ today: '2027-01-01', celebrate: true, rows: flawless }).element)).not.toBeNull();
      expect(burst(render({ today: '2027-01-01', celebrate: true, streak: streakOf(7) }).element)).not.toBeNull();
      expect(burst(render({ today: '2027-01-01', celebrate: true, streak: streakOf(8) }).element)).toBeNull();
      expect(burst(render({ today: '2027-01-01', rows: flawless, streak: streakOf(7) }).element)).toBeNull();
    });
  });
});
