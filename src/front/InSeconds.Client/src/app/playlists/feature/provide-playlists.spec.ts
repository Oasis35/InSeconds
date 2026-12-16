import { TestBed } from '@angular/core/testing';
import { HOME_ENTRY_ORDER, HOME_MODE_ENTRIES } from '../../core/shell/home-mode-entries/home-mode-entries';
import { providePlaylists } from './provide-playlists';

describe('providePlaylists', () => {
  it('l\'entrée de la tuile vient après la carte amis et ne passe jamais devant le résultat du jour', () => {
    TestBed.configureTestingModule({ providers: [providePlaylists()] });
    const [entry] = TestBed.inject(HOME_MODE_ENTRIES);

    expect(entry.order).toBe(HOME_ENTRY_ORDER.playlists);
    expect(entry.order).toBeGreaterThan(HOME_ENTRY_ORDER.friends);
    expect(entry.leadsWhenChallengesDone).toBeUndefined();
  });
});
