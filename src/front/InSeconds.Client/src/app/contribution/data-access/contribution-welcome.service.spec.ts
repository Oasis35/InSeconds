import { TestBed } from '@angular/core/testing';
import { MemoryStoragePort, StoragePort } from '../../core/storage/storage.port';
import { ContributionWelcomeService, INVITE_HIDDEN_KEY, WELCOME_SEEN_KEY } from './contribution-welcome.service';

describe('ContributionWelcomeService', () => {
  function create(storage: MemoryStoragePort): ContributionWelcomeService {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: StoragePort, useValue: storage }] });
    return TestBed.inject(ContributionWelcomeService);
  }

  it('retient la popup vue et le bloc masqué, chacun de son côté, d\'une visite à l\'autre', () => {
    const storage = new MemoryStoragePort();
    const first = create(storage);
    expect([first.welcomeSeen(), first.inviteHidden()]).toEqual([false, false]);

    first.hideInvite();
    expect([first.welcomeSeen(), first.inviteHidden()]).toEqual([false, true]);
    expect(storage.get(INVITE_HIDDEN_KEY)).toBe('1');

    first.markWelcomeSeen();
    expect(storage.get(WELCOME_SEEN_KEY)).toBe('1');
    const next = create(storage);
    expect([next.welcomeSeen(), next.inviteHidden()]).toEqual([true, true]);
  });
});
