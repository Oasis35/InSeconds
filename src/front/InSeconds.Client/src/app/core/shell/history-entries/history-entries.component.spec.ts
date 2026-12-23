import { Component, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { flushMicrotasks } from '../../testing/settle';
import { HISTORY_ENTRIES } from './history-entries';
import { HistoryEntriesComponent } from './history-entries.component';

@Component({ selector: 'app-fake-first', template: '<p data-testid="first">first</p>' })
class FirstComponent {}
@Component({ selector: 'app-fake-second', template: '<p data-testid="second">second</p>' })
class SecondComponent {}
@Component({ selector: 'app-fake-empty', template: '' })
class EmptyComponent {}

describe('HistoryEntriesComponent', () => {
  async function render(entries: { order: number; load: () => Promise<Type<unknown>> }[]) {
    TestBed.configureTestingModule({ providers: [{ provide: HISTORY_ENTRIES, useValue: entries }] });
    const fixture = TestBed.createComponent(HistoryEntriesComponent);
    fixture.detectChanges();
    await flushMicrotasks();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('ne montre rien sans fournisseur', async () => {
    const element = await render([]);

    expect(element.children).toHaveLength(0);
  });

  it("tant qu'aucune entrée n'a rien à montrer, l'emplacement ne prend pas de place dans la page", async () => {
    const element = await render([{ order: 10, load: async () => EmptyComponent }]);

    expect(element.children).toHaveLength(1);
    expect(element.className).toContain('[&:not(:has(>:not(:empty)))]:hidden');
  });

  it('pose chaque entrée dans l\'ordre de son order, quel que soit l\'ordre des fournisseurs', async () => {
    const element = await render([
      { order: 20, load: async () => SecondComponent },
      { order: 10, load: async () => FirstComponent },
    ]);

    expect([...element.querySelectorAll('[data-testid]')].map(e => e.getAttribute('data-testid'))).toEqual(['first', 'second']);
  });

  it('une entrée qui ne se charge pas n\'empêche pas les autres', async () => {
    const element = await render([
      { order: 10, load: () => Promise.reject(new Error('réseau')) },
      { order: 20, load: async () => SecondComponent },
    ]);

    expect(element.querySelector('[data-testid="second"]')).not.toBeNull();
  });
});
