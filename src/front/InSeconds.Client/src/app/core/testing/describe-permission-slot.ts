import { ChangeDetectionStrategy, Component, InjectionToken, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SessionStore } from '../session/session.store';
import { flushMicrotasks } from './settle';

@Component({ selector: 'app-fake-slot-content', template: '<a data-testid="fake-slot-content">Contenu</a>', changeDetection: ChangeDetectionStrategy.OnPush })
class FakeSlotContentComponent {}

function renderSlot<T>(slot: Type<unknown>, token: InjectionToken<T>, load: () => Promise<Type<unknown>>) {
  TestBed.configureTestingModule({ providers: [{ provide: token, useValue: { load } }] });
  const session = TestBed.inject(SessionStore);
  const fixture = TestBed.createComponent(slot);
  const settle = async () => {
    fixture.detectChanges();
    await flushMicrotasks();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  return { session, settle, element: fixture.nativeElement as HTMLElement };
}

/** Les cas communs aux emplacements réservés à un droit : le composant du jeton n'est chargé qu'à un compte qui a le droit. */
export function describePermissionSlot<T>(slot: Type<unknown>, token: InjectionToken<T>, permission: string, otherPermission: string): void {
  describe(slot.name.replace(/^_/, ''), () => {
    const player = (permissions: string[]) => ({ id: 'p1', pseudo: 'Alice', email: 'a@example.com', isGuest: false, isAdmin: false, permissions });

    const render = (load: () => Promise<Type<unknown>>) => renderSlot(slot, token, load);

    it('ne charge rien pour un compte sans le droit', async () => {
      const load = vi.fn(() => Promise.resolve(FakeSlotContentComponent));
      const { session, settle, element } = render(load);
      session.signedIn(player([otherPermission]));

      await settle();

      expect(load).not.toHaveBeenCalled();
      expect(element.querySelector('[data-testid="fake-slot-content"]')).toBeNull();
    });

    it('charge le composant une fois, dès que le droit est connu', async () => {
      const load = vi.fn(() => Promise.resolve(FakeSlotContentComponent));
      const { session, settle, element } = render(load);
      await settle();
      expect(load).not.toHaveBeenCalled();

      session.signedIn(player([permission]));
      await settle();
      session.signedIn(player([permission, otherPermission]));
      await settle();

      expect(load).toHaveBeenCalledTimes(1);
      expect(element.querySelector('[data-testid="fake-slot-content"]')).not.toBeNull();
    });

    it('un composant qui ne se charge pas ne casse rien', async () => {
      const { session, settle, element } = render(() => Promise.reject(new Error('réseau')));
      session.signedIn(player([permission]));

      await settle();

      expect(element.querySelector('a')).toBeNull();
    });
  });
}
