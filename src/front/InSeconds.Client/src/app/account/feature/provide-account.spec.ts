import { DOCUMENT } from '@angular/common';
import { ApplicationInitStatus, PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SessionStore } from '../../core/session/session.store';
import { LanguageService } from '../../core/i18n/language.service';
import { ARRIVAL_SOURCE_KEY } from '../data-access/arrival-source.service';
import { NotificationSync } from '../data-access/notification-sync';
import { SessionLoader } from '../data-access/session-loader';
import { provideAccount } from './provide-account';

describe('provideAccount', () => {
  afterEach(() => sessionStorage.removeItem(ARRIVAL_SOURCE_KEY));

  async function start(platform: 'browser' | 'server', href: string): Promise<ReturnType<typeof vi.fn>> {
    const ensureLoaded = vi.fn(() => Promise.resolve());
    TestBed.configureTestingModule({
      providers: [
        provideAccount(),
        { provide: PLATFORM_ID, useValue: platform },
        { provide: DOCUMENT, useValue: { location: { href }, referrer: '' } },
        { provide: SessionLoader, useValue: { ensureLoaded } },
      ],
    });
    await TestBed.inject(ApplicationInitStatus).donePromise;
    return ensureLoaded;
  }

  it('au démarrage du navigateur, note la source d\'arrivée du lien puis lance la lecture de l\'identité', async () => {
    const ensureLoaded = await start('browser', 'https://inseconds.cc/?utm_source=instagram');

    expect(sessionStorage.getItem(ARRIVAL_SOURCE_KEY)).toBe('instagram');
    expect(ensureLoaded).toHaveBeenCalledOnce();
  });

  it('au prérendu, ni source ni lecture : il n\'y a ni onglet ni API', async () => {
    const ensureLoaded = await start('server', 'https://inseconds.cc/?utm_source=instagram');

    expect(sessionStorage.getItem(ARRIVAL_SOURCE_KEY)).toBeNull();
    expect(ensureLoaded).not.toHaveBeenCalled();
  });

  it('renvoie l\'abonnement pour un invité, puis quand il devient un compte', async () => {
    const sync = vi.fn(() => Promise.resolve());
    TestBed.configureTestingModule({
      providers: [
        provideAccount(),
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: SessionLoader, useValue: { ensureLoaded: () => Promise.resolve() } },
        { provide: LanguageService, useValue: { current: () => 'fr' } },
        { provide: NotificationSync, useValue: { sync } },
      ],
    });
    await TestBed.inject(ApplicationInitStatus).donePromise;
    const session = TestBed.inject(SessionStore);
    const guest = { id: 'p1', pseudo: null, email: null, isGuest: true, isAdmin: false };

    session.signedIn(guest);
    TestBed.tick();
    await vi.waitFor(() => expect(sync).toHaveBeenCalledTimes(1));

    session.signedIn({ ...guest, pseudo: 'Alice', email: 'a@example.com', isGuest: false });
    TestBed.tick();
    await vi.waitFor(() => expect(sync).toHaveBeenCalledTimes(2));
  });
});
