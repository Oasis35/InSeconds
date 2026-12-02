import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { ChallengeTrackStats } from '../../../domain/challenge';
import { rankTracks } from '../../../domain/day-view';
import { ChallengeTrackStatsComponent } from './challenge-track-stats.component';

const track = (overrides: Partial<ChallengeTrackStats> = {}): ChallengeTrackStats => ({
  position: 2, artist: 'Daft Punk', title: 'One More Time', totalAnswers: 40, artistCorrectRate: 72.4, titleCorrectRate: 45.5,
  extendedRate: 18, avgListenedSeconds: 3.2, guessTimeDistribution: [], notFoundCount: 4, ...overrides,
});

describe('ChallengeTrackStatsComponent', () => {
  function render(value: ChallengeTrackStats, rank = 2) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(ChallengeTrackStatsComponent);
    fixture.componentRef.setInput('ranked', rankTracks([value])[0]);
    fixture.componentRef.setInput('rank', rank);
    const showChart = vi.fn();
    fixture.componentInstance.showChart.subscribe(showChart);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    // Les quatre valeurs, dans l'ordre de la grille : artiste, titre, prolongation, écoute moyenne.
    const values = Array.from(element.querySelectorAll<HTMLElement>('.grid > div > span:last-child'));
    const success = element.querySelector<HTMLElement>('[data-testid="track-success"]')!;
    return { fixture, element, showChart, values, success, valueText: (i: number) => values[i].textContent!.replace(/\s+/g, ' ').trim(),
      bar: element.querySelector<HTMLElement>('.h-1.rounded-full.transition-all')! };
  }

  it('le rang dans le classement, l\'artiste et le titre du morceau', () => {
    expect(render(track(), 3).element.querySelector('p')!.textContent!.trim()).toBe('3. Daft Punk - One More Time');
  });

  it('le taux de réussite (artiste ou titre trouvé) avec son effectif', () => {
    const { success } = render(track({ totalAnswers: 40, notFoundCount: 4 }));

    expect(success.textContent).toContain('90 %');
    expect(success.textContent).toContain('admin.dashboard.trackAnswers');
    expect(success.getAttribute('data-small')).toBe('false');
    expect(success.classList.contains('opacity-50')).toBe(false);
  });

  it('un petit effectif est grisé', () => {
    const { success } = render(track({ totalAnswers: 3, notFoundCount: 0 }));

    expect(success.getAttribute('data-small')).toBe('true');
    expect(success.classList.contains('opacity-50')).toBe(true);
  });

  it('sans réponse : un trait partout, jamais « 0 % »', () => {
    const { success, valueText, bar } = render(track({ totalAnswers: 0, notFoundCount: 0, artistCorrectRate: 0, titleCorrectRate: 0, extendedRate: 0 }));

    expect(success.textContent).toContain('-');
    expect(success.textContent).not.toContain('0 %');
    expect([valueText(0), valueText(1), valueText(2)]).toEqual(['-', '-', '-']);
    expect(bar.style.width).toBe('0%');
  });

  it('les taux arrondis à l\'entier, avec leur pourcentage', () => {
    const { valueText } = render(track({ artistCorrectRate: 72.4, titleCorrectRate: 45.5, extendedRate: 18 }));

    expect(valueText(0)).toBe('72%');
    expect(valueText(1)).toBe('46%');
    expect(valueText(2)).toBe('18%');
  });

  it('l\'écoute moyenne en secondes, ou un trait quand personne n\'a écouté', () => {
    expect(render(track({ avgListenedSeconds: 3.2 })).valueText(3)).toBe('3,2 s');
    expect(render(track({ avgListenedSeconds: null })).valueText(3)).toBe('-');
  });

  it.each([[75, 'var(--color-success)'], [60, 'var(--color-success)'], [45, 'var(--color-warn)'], [30, 'var(--color-warn)'], [10, 'var(--color-fail)']])(
    'un taux de %s%% est coloré %s, pour l\'artiste, le titre et la barre de réussite', (rate, color) => {
      const { values, bar } = render(track({ totalAnswers: 100, notFoundCount: 100 - rate, artistCorrectRate: rate, titleCorrectRate: rate }));

      expect(values[0].style.color).toBe(color);
      expect(values[1].style.color).toBe(color);
      expect(bar.style.background).toBe(color);
      expect(bar.style.width).toBe(`${rate}%`);
    });

  it('la prolongation et l\'écoute moyenne gardent la couleur neutre, quel que soit leur taux', () => {
    const { values } = render(track({ extendedRate: 5, avgListenedSeconds: 9 }));

    expect(values[2].style.color).toBe('var(--text-light)');
    expect(values[3].style.color).toBe('var(--text-light)');
  });

  it('l\'icône de la répartition des temps émet le morceau', () => {
    const value = track({ position: 4 });
    const { element, showChart } = render(value);

    element.querySelector<HTMLButtonElement>('button[aria-label="admin.challenges.showChart"]')!.click();

    expect(showChart).toHaveBeenCalledTimes(1);
    expect(showChart).toHaveBeenCalledWith(value);
  });
});
