import { InjectionToken, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SessionStore } from '../session/session.store';
import { flushMicrotasks } from './settle';

/** Un compte avec ces droits. */
export function playerWith(permissions: string[]) {
  return { id: 'p1', pseudo: 'Alice', email: 'a@example.com', isGuest: false, isAdmin: false, permissions };
}

/** Rend un emplacement de l'en-tête, dont le jeton fournit le composant à charger. */
export function renderSlot<T>(slot: Type<unknown>, token: InjectionToken<T>, load: () => Promise<Type<unknown>>) {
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
