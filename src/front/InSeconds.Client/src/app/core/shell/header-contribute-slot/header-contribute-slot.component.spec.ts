import { Component, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { flushMicrotasks } from '../../testing/settle';
import { SessionStore } from '../../session/session.store';
import { HEADER_CONTRIBUTE } from './header-contribute-slot';
import { HeaderContributeSlotComponent } from './header-contribute-slot.component';

@Component({ selector: 'app-fake-contribute', template: '<a data-testid="fake-contribute">Contribuer</a>' })
class FakeContributeComponent {}

describe('HeaderContributeSlotComponent', () => {
  const player = (permissions: string[]) => ({ id: 'p1', pseudo: 'Alice', email: 'a@example.com', isGuest: false, isAdmin: false, permissions });

  function render(load: () => Promise<Type<unknown>>) {
    TestBed.configureTestingModule({ providers: [{ provide: HEADER_CONTRIBUTE, useValue: { load } }] });
    const session = TestBed.inject(SessionStore);
    const fixture = TestBed.createComponent(HeaderContributeSlotComponent);
    const settle = async () => {
      fixture.detectChanges();
      await flushMicrotasks();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    return { session, settle, element: fixture.nativeElement as HTMLElement };
  }

  it('ne charge rien pour un compte sans le droit', async () => {
    const load = vi.fn(async () => FakeContributeComponent);
    const { session, settle, element } = render(load);
    session.signedIn(player(['players.tester']));

    await settle();

    expect(load).not.toHaveBeenCalled();
    expect(element.querySelector('[data-testid="fake-contribute"]')).toBeNull();
  });

  it('charge le composant une fois, dès que le droit est connu', async () => {
    const load = vi.fn(async () => FakeContributeComponent);
    const { session, settle, element } = render(load);
    await settle();
    expect(load).not.toHaveBeenCalled();

    session.signedIn(player(['catalogue.contribute']));
    await settle();
    session.signedIn(player(['catalogue.contribute', 'players.tester']));
    await settle();

    expect(load).toHaveBeenCalledTimes(1);
    expect(element.querySelector('[data-testid="fake-contribute"]')).not.toBeNull();
  });

  it('un composant qui ne se charge pas ne casse rien', async () => {
    const { session, settle, element } = render(() => Promise.reject(new Error('réseau')));
    session.signedIn(player(['catalogue.contribute']));

    await settle();

    expect(element.querySelector('a')).toBeNull();
  });
});
