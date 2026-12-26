import { Component, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { flushMicrotasks } from '../../testing/settle';
import { SessionStore } from '../../session/session.store';
import { HEADER_BELL } from './header-bell-slot';
import { HeaderBellSlotComponent } from './header-bell-slot.component';

@Component({ selector: 'app-fake-bell', template: '<a data-testid="fake-bell">Cloche</a>' })
class FakeBellComponent {}

describe('HeaderBellSlotComponent', () => {
  const player = (permissions: string[]) => ({ id: 'p1', pseudo: 'Alice', email: 'a@example.com', isGuest: false, isAdmin: false, permissions });

  function render(load: () => Promise<Type<unknown>>) {
    TestBed.configureTestingModule({ providers: [{ provide: HEADER_BELL, useValue: { load } }] });
    const session = TestBed.inject(SessionStore);
    const fixture = TestBed.createComponent(HeaderBellSlotComponent);
    const settle = async () => {
      fixture.detectChanges();
      await flushMicrotasks();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    return { session, settle, element: fixture.nativeElement as HTMLElement };
  }

  it('ne charge rien pour un compte sans le droit', async () => {
    const load = vi.fn(async () => FakeBellComponent);
    const { session, settle, element } = render(load);
    session.signedIn(player(['catalogue.contribute']));

    await settle();

    expect(load).not.toHaveBeenCalled();
    expect(element.querySelector('[data-testid="fake-bell"]')).toBeNull();
  });

  it('charge le composant une fois, dès que le droit est connu', async () => {
    const load = vi.fn(async () => FakeBellComponent);
    const { session, settle, element } = render(load);
    await settle();
    expect(load).not.toHaveBeenCalled();

    session.signedIn(player(['playlists.access']));
    await settle();
    session.signedIn(player(['playlists.access', 'catalogue.contribute']));
    await settle();

    expect(load).toHaveBeenCalledTimes(1);
    expect(element.querySelector('[data-testid="fake-bell"]')).not.toBeNull();
  });

  it('un composant qui ne se charge pas ne casse rien', async () => {
    const { session, settle, element } = render(() => Promise.reject(new Error('réseau')));
    session.signedIn(player(['playlists.access']));

    await settle();

    expect(element.querySelector('a')).toBeNull();
  });
});
