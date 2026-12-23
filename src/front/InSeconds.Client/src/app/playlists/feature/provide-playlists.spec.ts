import { TestBed } from '@angular/core/testing';
import { HEADER_BELL } from '../../core/shell/header-bell-slot/header-bell-slot';
import { HOME_ENTRY_ORDER, HOME_MODE_ENTRIES } from '../../core/shell/home-mode-entries/home-mode-entries';
import { providePlaylists } from './provide-playlists';

describe('providePlaylists', () => {
  it('« Tes défis » vient juste sous le défi du jour, et l\'en-tête reçoit la cloche', () => {
    TestBed.configureTestingModule({ providers: [providePlaylists()] });
    const [challenges] = TestBed.inject(HOME_MODE_ENTRIES);

    expect(challenges.order).toBe(HOME_ENTRY_ORDER.challenges);
    expect(challenges.order).toBeLessThan(HOME_ENTRY_ORDER.friends);
    expect(challenges.leadsWhenChallengesDone).toBeUndefined();
    expect(TestBed.inject(HEADER_BELL)).not.toBeNull();
  });

  it('l\'entrée de la tuile vient après la carte amis et ne passe jamais devant le résultat du jour', () => {
    TestBed.configureTestingModule({ providers: [providePlaylists()] });
    const [, entry] = TestBed.inject(HOME_MODE_ENTRIES);

    expect(entry.order).toBe(HOME_ENTRY_ORDER.playlists);
    expect(entry.order).toBeGreaterThan(HOME_ENTRY_ORDER.friends);
    expect(entry.leadsWhenChallengesDone).toBeUndefined();
  });
});
