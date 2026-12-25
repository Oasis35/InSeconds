import { TestBed } from '@angular/core/testing';
import { SwPush } from '@angular/service-worker';
import { of } from 'rxjs';
import { PushPort } from './push.port';

describe('PushPort', () => {
  const raw = { toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: 'p', auth: 'a' } }) } as unknown as PushSubscription;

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

  it('se désabonne seulement quand il y a un abonnement', async () => {
    const unsubscribe = vi.fn(async () => undefined);
    const push = port({ isEnabled: true, subscription: of(null), unsubscribe });

    await push.unsubscribe();

    expect(unsubscribe).not.toHaveBeenCalled();
  });
});
