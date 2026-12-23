import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { YesterdayCardComponent } from './yesterday-card.component';

describe('YesterdayCardComponent', () => {
  it('la date en tuile, une barre par morceau à la mesure de ceux qui ont trouvé, et les réponses du jour au bout de « Voir »', () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService(), provideRouter([])] });
    const fixture = TestBed.createComponent(YesterdayCardComponent);
    const hardest = { position: 2, artist: 'Portishead', title: 'Roads', foundPercent: 0 };
    fixture.componentRef.setInput('day', { date: '2026-12-22', tracks: [{ position: 1, artist: 'Eminem', title: 'Stan', foundPercent: 100 }, hardest], hardest });
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('app-block-tile')?.textContent).toContain('22');
    expect(element.querySelector('[data-testid="home-yesterday-see"]')?.getAttribute('href')).toBe('/history/daily/2026-12-22');
    const bars = [...element.querySelectorAll<HTMLElement>('[data-testid="home-yesterday-track"]')];
    expect(bars.map(bar => bar.querySelector('b')?.textContent?.replace(/\s/g, ' '))).toEqual(['100 %', '0 %']);
    // Une barre à 0 % reste une barre.
    expect(bars.map(bar => bar.querySelector<HTMLElement>('[style*="height"]')?.style.height)).toEqual(['80px', '3px']);
  });
});
