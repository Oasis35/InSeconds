import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { players } from '../../data-access/testing/fake-live-api';
import { LiveRosterComponent } from './live-roster.component';

describe('LiveRosterComponent', () => {
  async function render(names: readonly string[], you = false) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(LiveRosterComponent);
    fixture.componentRef.setInput('riders', players(...names));
    fixture.componentRef.setInput('you', you);
    await fixture.whenStable();
    return [...(fixture.nativeElement as HTMLElement).querySelectorAll('li')].map(li => (li.querySelector('b') ?? li).textContent!.trim());
  }

  it('un joueur par ligne, « Toi » en tête une fois rejoint ; personne : l\'écran le dit', async () => {
    expect(await render(['Léa*', 'Tom'], true)).toEqual(['live.you', 'Léa', 'Tom']);
    TestBed.resetTestingModule();
    expect(await render([])).toEqual(['live.riders.alone']);
  });

  it('au-delà de huit, les autres se comptent', async () => {
    expect((await render(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'])).slice(7)).toEqual(['H', 'live.others.hidden']);
  });
});
