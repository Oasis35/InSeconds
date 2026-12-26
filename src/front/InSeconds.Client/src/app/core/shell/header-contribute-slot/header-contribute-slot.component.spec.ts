import { Component, Type } from '@angular/core';
import { playerWith, renderSlot } from '../../testing/render-slot';
import { HEADER_CONTRIBUTE } from './header-contribute-slot';
import { HeaderContributeSlotComponent } from './header-contribute-slot.component';

@Component({ selector: 'app-fake-contribute', template: '<a data-testid="fake-contribute">Contribuer</a>' })
class FakeContributeComponent {}

describe('HeaderContributeSlotComponent', () => {
  const render = (load: () => Promise<Type<unknown>>) => renderSlot(HeaderContributeSlotComponent, HEADER_CONTRIBUTE, load);

  it('ne charge rien pour un compte sans le droit', async () => {
    const load = vi.fn(async () => FakeContributeComponent);
    const { session, settle, element } = render(load);
    session.signedIn(playerWith(['players.tester']));

    await settle();

    expect(load).not.toHaveBeenCalled();
    expect(element.querySelector('[data-testid="fake-contribute"]')).toBeNull();
  });

  it('charge le composant une fois, dès que le droit est connu', async () => {
    const load = vi.fn(async () => FakeContributeComponent);
    const { session, settle, element } = render(load);
    await settle();
    expect(load).not.toHaveBeenCalled();

    session.signedIn(playerWith(['catalogue.contribute']));
    await settle();
    session.signedIn(playerWith(['catalogue.contribute', 'players.tester']));
    await settle();

    expect(load).toHaveBeenCalledTimes(1);
    expect(element.querySelector('[data-testid="fake-contribute"]')).not.toBeNull();
  });

  it('un composant qui ne se charge pas ne casse rien', async () => {
    const { session, settle, element } = render(() => Promise.reject(new Error('réseau')));
    session.signedIn(playerWith(['catalogue.contribute']));

    await settle();

    expect(element.querySelector('a')).toBeNull();
  });
});
