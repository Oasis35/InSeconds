import { TestBed } from '@angular/core/testing';
import { TranslateService, provideTranslateService } from '@ngx-translate/core';
import { Streak } from '../../domain/streak';
import { HomeChallengeCardComponent } from './home-challenge-card.component';

const PROTECTED: Streak = {
  status: 'protected', streak: 12, freezes: 1, maxFreezes: 2, freezeEveryDays: 7,
  nextFreezeInDays: 2, missedDays: 1, lostStreak: null, lastPlayedDate: null,
};

describe('HomeChallengeCardComponent', () => {
  function render(inputs: Record<string, unknown> = {}) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(HomeChallengeCardComponent);
    fixture.componentRef.setInput('trackCount', 5);
    fixture.componentRef.setInput('linked', true);
    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    return { fixture, element, q: (id: string) => element.querySelector(`[data-testid="${id}"]`) };
  }

  it('« Commencer » lance la partie', () => {
    const { fixture, q } = render();
    const spy = vi.fn();
    fixture.componentInstance.startGame.subscribe(spy);
    (q('home-start') as HTMLButtonElement).click();
    expect(spy).toHaveBeenCalled();
  });

  it("admin, défi avec un morceau imposé : bouton désactivé et la phrase qui le dit", () => {
    const { q } = render({ adminLocked: true, remaining: { unit: 'hours', value: 6 } });
    expect(q('home-remaining')).toBeNull();
    expect(q('home-start')?.textContent?.trim()).toBe('daily.welcome.start');
    expect((q('home-start') as HTMLButtonElement).disabled).toBe(true);
    expect(q('home-admin-locked')?.textContent).toContain('daily.homeCard.adminLocked');
  });

  it('la carte du défi n\'a pas de cadre : le bouton plein porte la prochaine action', () => {
    expect(render().q('home-challenge')?.classList).not.toContain('tube-amber');
  });

  it('« Blind test du jour » puis le nombre de morceaux, en texte', () => {
    const { element } = render();
    expect(element.querySelector('h2')?.textContent?.trim()).toBe('daily.welcome.title');
    expect(element.textContent).toContain('daily.homeCard.tracks');
  });

  it('le record du joueur passe avant la médiane des autres', () => {
    const { q } = render({ bestScore: 3120, yesterdayMedian: 1840 });
    expect(q('welcome-record')?.textContent).toMatch(/3\s120/);
    expect(q('welcome-target')).toBeNull();
  });

  it('sans record : la médiane d’hier ; sans rien : aucune ligne, ni ligne d’état', () => {
    expect(render({ yesterdayMedian: 1840 }).q('welcome-target')?.textContent).toMatch(/1\s840/);
    const empty = render();
    expect(empty.q('welcome-record')).toBeNull();
    expect(empty.q('welcome-target')).toBeNull();
    expect(empty.q('home-status')).toBeNull();
  });

  it('le record (ou la médiane) et le temps qui reste tiennent sur une seule ligne d’état', () => {
    const { q } = render({ bestScore: 5000, remaining: { unit: 'hours', value: 6 } });
    const status = q('home-status');
    expect(status?.contains(q('welcome-record'))).toBe(true);
    expect(status?.contains(q('home-remaining'))).toBe(true);
  });

  it('la tuile du jour porte le jour et le numéro, et la date en toutes lettres pour les lecteurs d’écran', () => {
    const { q } = render({ dateLabel: 'vendredi 18 décembre', dayTile: { weekday: 'ven.', day: '18' } });
    expect(q('welcome-date')?.textContent).toContain('ven.');
    expect(q('welcome-date')?.textContent).toContain('18');
    expect(q('welcome-date')?.getAttribute('aria-label')).toBe('vendredi 18 décembre');
    expect(render().q('welcome-date')).toBeNull();
  });

  it('sans temps donné : pas de compte à rebours', () => {
    expect(render().q('home-remaining')).toBeNull();
  });

  it('le temps qui reste : en heures, en minutes sous une heure, « restante » au singulier', () => {
    expect(render({ remaining: { unit: 'hours', value: 6 } }).q('home-remaining')?.textContent).toContain('daily.homeCard.leftHours');
    expect(render({ remaining: { unit: 'minutes', value: 40 } }).q('home-remaining')?.textContent).toContain('daily.homeCard.leftMinutes');
    expect(render({ remaining: { unit: 'hours', value: 6 } }).q('home-remaining')?.textContent).toContain('daily.homeCard.left.other');
    expect(render({ remaining: { unit: 'minutes', value: 1 } }).q('home-remaining')?.textContent).toContain('daily.homeCard.left.one');
  });

  it('la règle en une phrase, seulement pour qui n’a jamais joué', () => {
    expect(render({ firstGame: true }).q('welcome-how-to')?.textContent).toContain('daily.homeCard.rule');
    expect(render().q('welcome-how-to')).toBeNull();
    expect(render({ firstGame: true, completedCount: 2 }).q('welcome-how-to')).toBeNull();
  });

  it('une série protégée par un gel le dit', () => {
    expect(render({ streak: PROTECTED }).q('frozen-line')).not.toBeNull();
    expect(render().q('frozen-line')).toBeNull();
  });

  it('une partie en pause propose « Reprendre » et « Abandonner » en lien discret', () => {
    const { fixture, q } = render({ completedCount: 2 });
    expect(q('home-paused-progress')?.textContent).toContain('gameplay.resume.progress.other');
    expect(q('home-start')?.textContent).toContain('gameplay.resume.resume');
    const spy = vi.fn();
    fixture.componentInstance.abandon.subscribe(spy);
    (q('home-abandon') as HTMLButtonElement).click();
    expect(spy).toHaveBeenCalled();
  });

  it('sans partie en cours, pas de lien « Abandonner »', () => {
    expect(render().q('home-abandon')).toBeNull();
  });

  describe('une phrase au-dessus du bouton', () => {
    const phrases = (q: (id: string) => Element | null) => ['home-line', 'welcome-how-to', 'home-ready'].filter(id => q(id) !== null);

    it('toujours une, et une seule, quand la partie est à jouer', () => {
      expect(phrases(render({ firstGame: true }).q)).toEqual(['welcome-how-to']);
      expect(phrases(render().q)).toEqual(['home-ready']);
      expect(phrases(render({ recap: { yesterdayScore: 2300, averageScore: 2000, weekGames: 6, weekFirstStepFound: 0 } }).q)).toEqual(['home-line']);
      expect(phrases(render({ recap: { yesterdayScore: 2000, averageScore: 2000, weekGames: 6, weekFirstStepFound: 0 } }).q)).toEqual(['home-ready']);
    });

    it('la phrase simple a ses deux variantes dans les traductions', () => {
      expect(render().q('home-ready')?.textContent).toMatch(/daily\.homeCard\.ready\.[01]/);
    });

    it('partie en pause : ni phrase ni ligne d\'état, l\'avancement est dans l\'en-tête', () => {
      const { q } = render({ completedCount: 2, bestScore: 5000, remaining: { unit: 'hours', value: 6 } });
      expect(phrases(q.bind(null))).toEqual([]);
      expect(q('home-status')).toBeNull();
    });
  });

  describe('accueil d\'un habitué', () => {
    const RECAP = { yesterdayScore: 2300, averageScore: 2000, weekGames: 6, weekFirstStepFound: 0 };

    it('une phrase sur lui, et le libellé du bouton y répond ; son record et le temps restant sont dans la ligne d’état', () => {
      const { q } = render({ recap: RECAP, remaining: { unit: 'hours', value: 5 }, bestScore: 4000 });
      expect(q('home-line')?.textContent).toContain('daily.homeLine.above');
      expect(q('home-start')?.textContent).toContain('daily.homeLine.above');
      expect(q('home-remaining')).not.toBeNull();
      expect(q('welcome-record')?.textContent).toMatch(/4\s000/);
    });

    it('la règle ne s\'affiche pas pour un habitué', () => {
      expect(render({ recap: RECAP }).q('welcome-how-to')).toBeNull();
    });

    it('le chiffre d\'un mauvais hier n\'est pas mis en ambre, celui d\'un bon hier si', () => {
      const valueColor = (yesterdayScore: number): string => {
        TestBed.resetTestingModule();
        TestBed.configureTestingModule({ providers: [provideTranslateService()] });
        const translate = TestBed.inject(TranslateService);
        const phrase = { '0': { phrase: '§ hier' }, '1': { phrase: '§ hier' } };
        translate.setTranslation('fr', { daily: { homeLine: { below: phrase, above: phrase } } });
        translate.use('fr');
        const fixture = TestBed.createComponent(HomeChallengeCardComponent);
        fixture.componentRef.setInput('trackCount', 5);
        fixture.componentRef.setInput('linked', true);
        fixture.componentRef.setInput('recap', { ...RECAP, yesterdayScore, averageScore: 2000 });
        fixture.detectChanges();
        const value = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="home-line"] b') as HTMLElement;
        return value.style.color;
      };
      expect(valueColor(900)).toContain('--text-hi');
      expect(valueColor(3000)).toContain('--color-accent-3');
    });

    it('rien à dire : le libellé par défaut, sans phrase', () => {
      const { q } = render({ recap: { ...RECAP, yesterdayScore: 2000 } });
      expect(q('home-line')).toBeNull();
      expect(q('home-start')?.textContent).toContain('daily.homeLine.default');
    });

    it('sans récap, ou en pause, ou au premier jeu : la carte d\'avant', () => {
      expect(render().q('home-start')?.textContent).toContain('daily.welcome.start');
      expect(render({ recap: RECAP, completedCount: 2 }).q('home-start')?.textContent).toContain('gameplay.resume.resume');
      expect(render({ recap: RECAP, firstGame: true }).q('home-line')).toBeNull();
    });
  });

  describe('la première ouverture du jour', () => {
    const flag = globalThis.window as { __disableAnimations?: boolean };
    const inputs = {
      dayTile: { weekday: 'ven.', day: '1' }, previousTile: { weekday: 'jeu.', day: '31' }, dateLabel: 'vendredi 1 janvier', remaining: { unit: 'hours', value: 5 },
    };
    const tile = (element: HTMLElement) => element.querySelector('[data-testid="block-tile-value"]')?.textContent;
    afterEach(() => delete flag.__disableAnimations);

    it('la tuile part d\'hier puis tourne jusqu\'à aujourd\'hui ; un lecteur d\'écran lit aujourd\'hui dès le départ', async () => {
      const { fixture, element, q } = render(inputs);
      expect(tile(element)).toBe('31');
      expect(q('welcome-date')?.getAttribute('aria-label')).toBe('vendredi 1 janvier');
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(tile(element)).toBe('1');
      }, { timeout: 3000 });
    });

    it('« Commencer » répond dès la première image', () => {
      const { fixture, q } = render(inputs);
      const spy = vi.fn();
      fixture.componentInstance.startGame.subscribe(spy);
      (q('home-start') as HTMLButtonElement).click();
      expect(spy).toHaveBeenCalled();
    });

    it('les autres ouvertures, et le mouvement réduit, montrent aujourd\'hui tout de suite', () => {
      expect(tile(render({ ...inputs, previousTile: null }).element)).toBe('1');
      flag.__disableAnimations = true;
      expect(tile(render(inputs).element)).toBe('1');
    });

    it('les minutes ne descendent pas depuis 24 : le vrai reste est là', () => {
      const { q } = render({ ...inputs, remaining: { unit: 'minutes', value: 12 } });
      expect(q('home-remaining')?.textContent).toContain('daily.homeCard.leftMinutes');
    });
  });
});
