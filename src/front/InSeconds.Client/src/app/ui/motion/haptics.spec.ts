import { vibrate } from './haptics';

const flag = globalThis.window as { __disableAnimations?: boolean };

describe('vibrate', () => {
  const original = Object.getOwnPropertyDescriptor(navigator, 'vibrate');
  const spy = vi.fn();

  function install(value: unknown) {
    Object.defineProperty(navigator, 'vibrate', { value, configurable: true });
  }

  beforeEach(() => spy.mockClear());
  afterEach(() => {
    delete flag.__disableAnimations;
    if (original) Object.defineProperty(navigator, 'vibrate', original);
    else delete (navigator as { vibrate?: unknown }).vibrate;
  });

  it('une réussite vibre en deux petits coups', () => {
    install(spy);
    vibrate('success');
    expect(spy).toHaveBeenCalledWith([20, 40, 30]);
  });

  it('ne vibre pas en mouvement réduit', () => {
    install(spy);
    flag.__disableAnimations = true;
    vibrate('miss');
    expect(spy).not.toHaveBeenCalled();
  });

  it('ne casse rien là où le navigateur ne sait pas vibrer (iPhone)', () => {
    install(undefined);
    expect(() => vibrate('light')).not.toThrow();
  });
});
