import { Component, Type } from '@angular/core';
import { playerWith, renderSlot } from '../../testing/render-slot';
import { HEADER_BELL } from './header-bell-slot';
import { HeaderBellSlotComponent } from './header-bell-slot.component';

@Component({ selector: 'app-fake-bell', template: '<a data-testid="fake-bell">Cloche</a>' })
class FakeBellComponent {}

describe('HeaderBellSlotComponent', () => {
  const render = (load: () => Promise<Type<unknown>>) => renderSlot(HeaderBellSlotComponent, HEADER_BELL, load);

  it('ne charge rien pour un compte sans le droit', async () => {
    const load = vi.fn(async () => FakeBellComponent);
    const { session, settle, element } = render(load);
    session.signedIn(playerWith(['catalogue.contribute']));

    await settle();

    expect(load).not.toHaveBeenCalled();
    expect(element.querySelector('[data-testid="fake-bell"]')).toBeNull();
  });

  it('charge le composant une fois, dès que le droit est connu', async () => {
    const load = vi.fn(async () => FakeBellComponent);
    const { session, settle, element } = render(load);
    await settle();
    expect(load).not.toHaveBeenCalled();

    session.signedIn(playerWith(['playlists.access']));
    await settle();
    session.signedIn(playerWith(['playlists.access', 'catalogue.contribute']));
    await settle();

    expect(load).toHaveBeenCalledTimes(1);
    expect(element.querySelector('[data-testid="fake-bell"]')).not.toBeNull();
  });

  it('un composant qui ne se charge pas ne casse rien', async () => {
    const { session, settle, element } = render(() => Promise.reject(new Error('réseau')));
    session.signedIn(playerWith(['playlists.access']));

    await settle();

    expect(element.querySelector('a')).toBeNull();
  });
});
