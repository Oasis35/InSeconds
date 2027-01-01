import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { ScoreRow } from '../../domain/group-scores';
import { ScoreListComponent } from './score-list.component';

describe('ScoreListComponent', () => {
  const week: ScoreRow[] = [
    { rank: 1, pseudo: 'Théo', isMe: false, value: 980, days: [false, false, true, false, true, false, true] },
    { rank: 2, pseudo: 'Clément', isMe: true, value: 600, days: [true, false, false, false, false, false, true] },
    { rank: null, pseudo: 'Sam', isMe: false, value: null, days: [false, false, false, false, false, false, false] },
  ];

  function render(rows: readonly ScoreRow[], unplayedKey?: string) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(ScoreListComponent);
    fixture.componentRef.setInput('rows', rows);
    if (unplayedKey) fixture.componentRef.setInput('unplayedKey', unplayedKey);
    fixture.detectChanges();
    return [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[data-testid="score-row"]')];
  }

  const text = (row: HTMLElement, id: string) => row.querySelector(`[data-testid="${id}"]`)?.textContent?.replace(/\s+/g, ' ').trim();

  it('une ligne par membre : rang, pseudo et points', () => {
    const rows = render(week);

    expect(rows).toHaveLength(3);
    expect(text(rows[0], 'score-rank')).toBe('1');
    expect(text(rows[0], 'score-pseudo')).toBe('Théo');
    expect(text(rows[0], 'score-value')).toBe('980');
  });

  it('sur la semaine, les jours joués à côté du pseudo, lus en entier par un lecteur d\'écran', () => {
    const rows = render(week);

    const days = rows[0].querySelector('[data-testid="score-days"]');
    expect(days?.getAttribute('data-played')).toBe('3');
    expect(days?.querySelector('[aria-hidden="true"]')?.textContent?.trim()).toBe('social.scores.daysShort');
    expect(days?.querySelector('.sr-only')?.textContent?.trim()).toBe('social.scores.daysPlayed');
  });

  it('sous chaque score, une barre à la mesure du premier', () => {
    const rows = render(week);

    const width = (row: HTMLElement) => row.querySelector<HTMLElement>('[data-testid="score-bar"]')?.style.width;
    expect(width(rows[0])).toBe('100%');
    expect(Number.parseFloat(width(rows[1])!)).toBeCloseTo(61.22, 1);
    expect(width(rows[2])).toBeUndefined();
  });

  it('personne au-dessus de zéro : des barres vides, sans division par zéro', () => {
    const rows = render([{ rank: 1, pseudo: 'Théo', isMe: false, value: 0, days: null }]);

    expect(rows[0].querySelector<HTMLElement>('[data-testid="score-bar"]')?.style.width).toBe('0%');
  });

  it('la ligne du joueur est en orange et dit « Toi » ; la barre des autres est violette', () => {
    const rows = render(week);

    expect(rows[1].getAttribute('data-me')).toBe('true');
    expect(text(rows[1], 'score-pseudo')).toBe('social.ranking.me');
    expect(rows[1].querySelector('[data-testid="score-value"]')?.classList).toContain('text-(--color-accent-3)');
    expect(rows[1].querySelector('[data-testid="score-bar"]')?.classList).toContain('bg-(--color-accent-3)');
    expect(rows[0].querySelector('[data-testid="score-value"]')?.classList).toContain('text-(--text-hi)');
    expect(rows[0].querySelector('[data-testid="score-bar"]')?.classList).toContain('bg-(--color-violet)');
  });

  it('un membre sans partie : pas de rang ni de valeur, le libellé demandé', () => {
    const rows = render(week, 'social.scores.notYet');

    expect(text(rows[2], 'score-rank')).toBe('–');
    expect(rows[2].querySelector('[data-testid="score-value"]')).toBeNull();
    expect(text(rows[2], 'score-unplayed')).toBe('social.scores.notYet');
  });

  it('le jour : pas de jours joués', () => {
    const rows = render([{ rank: 1, pseudo: 'Théo', isMe: false, value: 900, days: null }]);

    expect(rows[0].querySelector('[data-testid="score-days"]')).toBeNull();
    expect(text(rows[0], 'score-value')).toBe('900');
  });

  describe('à l\'ouverture', () => {
    const flag = globalThis.window as { __disableAnimations?: boolean };
    afterEach(() => delete flag.__disableAnimations);

    function arrive(gained: number, mine = 1) {
      TestBed.configureTestingModule({ providers: [provideTranslateService()] });
      const fixture = TestBed.createComponent(ScoreListComponent);
      const rows = [1, 2, 3, 4].map((rank, at) => ({ rank, pseudo: `J${rank}`, isMe: at === mine, value: 1000 - 100 * rank, days: null }));
      fixture.componentRef.setInput('rows', rows);
      fixture.componentRef.setInput('subject', 4);
      fixture.componentRef.setInput('gained', gained);
      fixture.detectChanges();
      TestBed.tick();
      const all = (selector: string) => [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(selector)].map(x => x.style.transform);
      return { bars: all('[data-testid="score-bar"]'), rows: all('[data-testid="score-row"]').map(x => x !== ''), fixture, all, data: rows };
    }

    it('les barres partent de zéro ; sans place gagnée, aucune ligne ne bouge', () => {
      const { bars, rows } = arrive(0);
      expect(bars).toHaveLength(4);
      expect(bars.every(x => x.includes('scale(0'))).toBe(true);
      expect(rows).toEqual([false, false, false, false]);
    });

    it('une place gagnée : la ligne du joueur part de celle qu\'il a dépassée, les autres restent', () => {
      expect(arrive(1).rows).toEqual([false, true, true, false]);
    });

    it('les mêmes scores relus ne rejouent rien', () => {
      const { fixture, all, data } = arrive(0);
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[data-testid="score-bar"]').forEach(bar => (bar.style.transform = ''));
      fixture.componentRef.setInput('rows', [...data]);
      fixture.detectChanges();
      expect(all('[data-testid="score-row"]').every(x => x === '')).toBe(true);
    });

    it('en mouvement réduit, tout est en place', () => {
      flag.__disableAnimations = true;
      const { bars, rows } = arrive(2);
      expect(bars.every(x => x === '')).toBe(true);
      expect(rows).toEqual([false, false, false, false]);
    });
  });
});
