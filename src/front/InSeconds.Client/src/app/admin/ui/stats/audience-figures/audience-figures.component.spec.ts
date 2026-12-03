import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { PlayerBreakdown } from '../../../domain/dashboard';
import { AudienceFiguresComponent } from './audience-figures.component';

describe('AudienceFiguresComponent', () => {
  function render(players: PlayerBreakdown | null) {
    TestBed.configureTestingModule({ imports: [AudienceFiguresComponent], providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(AudienceFiguresComponent);
    fixture.componentRef.setInput('arrived', 20);
    fixture.componentRef.setInput('arrivedWhoPlayed', 18);
    fixture.componentRef.setInput('active', 31);
    fixture.componentRef.setInput('days', 30);
    fixture.componentRef.setInput('players', players);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const text = (element: HTMLElement, id: string) => element.querySelector(`[data-testid="${id}"]`)?.textContent ?? '';

  it('arrivés, ont joué et actifs : trois chiffres', () => {
    const element = render(null);

    expect(text(element, 'figure-arrived')).toContain('20');
    expect(text(element, 'figure-played')).toContain('18');
    expect(text(element, 'figure-active')).toContain('31');
  });

  it('chaque chiffre a sa définition écrite sous les tuiles, pas en infobulle', () => {
    const element = render(null);

    for (const key of ['arrivedDef', 'playedDef', 'activeDef']) expect(text(element, 'figure-definitions')).toContain(`admin.audience.${key}`);
    expect(element.querySelector('[title]')).toBeNull();
  });

  it('les joueurs connus et vus, avec leur définition, seulement quand ils sont lus', () => {
    TestBed.resetTestingModule();
    const element = render({ totalGuests: 40, totalRegistered: 12, activeLast7Days: 21, activeLast30Days: 35 });
    const known = text(element, 'figure-known');

    expect(known).toContain('52');
    expect(known).toContain('21');
    expect(known).toContain('35');
    expect(known).toContain('admin.audience.seenDef');

    TestBed.resetTestingModule();
    expect(render(null).querySelector('[data-testid="figure-known"]')).toBeNull();
  });
});
