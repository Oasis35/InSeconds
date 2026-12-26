import { TestBed } from '@angular/core/testing';
import { SwPush } from '@angular/service-worker';
import { NEVER, of } from 'rxjs';
import { PushPort } from './push.port';

describe('PushPort', () => {
  const raw = { toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: 'p', auth: 'a' } }) } as unknown as PushSubscription;

  beforeEach(() => {
    vi.spyOn(navigator.serviceWorker, 'controller', 'get').mockReturnValue({} as ServiceWorker);
  });
  afterEach(() => vi.restoreAllMocks());

  function port(swPush: Partial<SwPush> | null): PushPort {
    TestBed.configureTestingModule({ providers: swPush ? [{ provide: SwPush, useValue: swPush }] : [] });
    return TestBed.inject(PushPort);
  }

  it('ne propose rien sans service worker', async () => {
    const push = port(null);

    expect(push.support()).toBe('none');
    expect(await push.current()).toBeNull();
    expect(await push.subscribe('cle')).toBeNull();
  });

  it("rend l'adresse et les clés de l'abonnement", async () => {
    const push = port({ isEnabled: true, subscription: of(raw), requestSubscription: vi.fn(async () => raw) });

    expect(await push.current()).toEqual({ endpoint: 'https://fcm.googleapis.com/x', p256dh: 'p', auth: 'a' });
    expect(await push.subscribe('cle')).toEqual({ endpoint: 'https://fcm.googleapis.com/x', p256dh: 'p', auth: 'a' });
  });

  it("n'attend pas un service worker qui n'a pas la main", async () => {
    const push = port({ isEnabled: true, subscription: NEVER });
    vi.spyOn(navigator.serviceWorker, 'controller', 'get').mockReturnValue(null);

    expect(await push.current()).toBeNull();
  });

  it('se désabonne seulement quand il y a un abonnement', async () => {
    const unsubscribe = vi.fn(async () => undefined);
    const push = port({ isEnabled: true, subscription: of(null), unsubscribe });

    await push.unsubscribe();

    expect(unsubscribe).not.toHaveBeenCalled();
  });

  it('prévient au retour au premier plan', () => {
    const onChange = vi.fn();
    port(null).watchPermission(onChange);

    document.dispatchEvent(new Event('visibilitychange'));

    expect(onChange).toHaveBeenCalled();
  });
});
