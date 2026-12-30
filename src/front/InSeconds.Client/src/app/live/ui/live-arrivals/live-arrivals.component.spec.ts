import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { players } from '../../data-access/testing/fake-live-api';
import { LivePlayer } from '../../domain/live-state';
import { LiveArrivalsComponent } from './live-arrivals.component';

describe('LiveArrivalsComponent', () => {
  function create() {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(LiveArrivalsComponent);
    const el = fixture.nativeElement as HTMLElement;
    return {
      show: async (answered: readonly LivePlayer[]) => { fixture.componentRef.setInput('answered', answered); await fixture.whenStable(); },
      text: () => el.querySelector('[data-testid="live-arrivals-text"]')!.textContent!.trim(),
      initials: () => [...el.querySelectorAll('app-live-avatar')].map(a => a.textContent!.trim()),
    };
  }

  it('dans l\'ordre où ils répondent, pas par ordre alphabétique', async () => {
    const { show, text, initials } = create();
    await show([]);
    expect([text(), initials()]).toEqual(['live.arrivals.none', []]);
    await show(players('Tom'));
    expect(text()).toBe('live.arrivals.one');
    await show(players('Léa*', 'Tom'));
    expect([text(), initials()]).toEqual(['live.arrivals.many', ['T', 'L']]);
  });

  it('au-delà de sept, le dernier rond compte les autres ; un nouveau morceau repart de personne', async () => {
    const { show, initials } = create();
    await show(players('A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'));
    expect(initials()).toEqual(['A', 'B', 'C', 'D', 'E', 'F', '+2']);
    // Un ami arrivé en dernier garde son rond.
    await show(players('A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'Zoé*'));
    expect(initials()).toEqual(['A', 'B', 'C', 'D', 'E', 'Z', '+3']);
    await show([]);
    expect(initials()).toEqual([]);
  });
});
