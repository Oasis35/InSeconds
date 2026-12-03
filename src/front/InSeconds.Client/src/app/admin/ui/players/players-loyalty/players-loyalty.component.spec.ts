import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { PlayersLoyaltyComponent } from './players-loyalty.component';

describe('PlayersLoyaltyComponent', () => {
  function render(rate: number | null) {
    TestBed.configureTestingModule({ imports: [PlayersLoyaltyComponent], providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(PlayersLoyaltyComponent);
    fixture.componentRef.setInput('streaks', { oneDay: 4, short: 3, long: 2, total: 9 });
    fixture.componentRef.setInput('nextDayReturnRate', rate);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('montre les séries par longueur, leur total et la part revenue le lendemain', () => {
    const element = render(61.6);

    expect(element.querySelector('[data-testid="streak-oneDay"]')?.textContent).toContain('4');
    expect(element.querySelector('[data-testid="streak-short"]')?.textContent).toContain('3');
    expect(element.querySelector('[data-testid="streak-long"]')?.textContent).toContain('2');
    expect(element.textContent).toContain('9');
    expect(element.querySelector('[data-testid="next-day-return"]')?.textContent).toContain('62 %');
  });

  it('sans joueur sur la période, pas de ligne du lendemain', () => {
    expect(render(null).querySelector('[data-testid="next-day-return"]')).toBeNull();
  });

  it('les compteurs sont des filtres : le clic émet la tranche, la tranche active est marquée, « tous les comptes » la retire', () => {
    TestBed.configureTestingModule({ imports: [PlayersLoyaltyComponent], providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(PlayersLoyaltyComponent);
    fixture.componentRef.setInput('streaks', { oneDay: 4, short: 3, long: 2, total: 9 });
    fixture.componentRef.setInput('activeBucket', 'short');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const changed = vi.fn(), cleared = vi.fn();
    fixture.componentInstance.bucketChange.subscribe(changed);
    fixture.componentInstance.cleared.subscribe(cleared);

    expect(element.querySelector('[data-testid="streak-short"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(element.querySelector('[data-testid="streak-long"]')?.getAttribute('aria-pressed')).toBe('false');
    element.querySelector<HTMLButtonElement>('[data-testid="streak-long"]')!.click();
    element.querySelector<HTMLButtonElement>('[data-testid="streak-clear"]')!.click();

    expect(changed).toHaveBeenCalledWith('long');
    expect(cleared).toHaveBeenCalled();
  });

  it('sans filtre posé, pas de lien « tous les comptes »', () => {
    expect(render(null).querySelector('[data-testid="streak-clear"]')).toBeNull();
  });
});
