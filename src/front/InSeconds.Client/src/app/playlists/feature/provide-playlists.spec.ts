import { TestBed } from '@angular/core/testing';
import { HOME_MODE_ENTRIES } from '../../core/shell/home-mode-entries/home-mode-entries';
import { playlistsTileShown } from './home-entry/playlists-tile-shown';
import { providePlaylists } from './provide-playlists';

describe('providePlaylists', () => {
  afterEach(() => playlistsTileShown.set(false));

  it('l\'entrée de la tuile ne passe devant le résultat du jour que lorsque la tuile porte une action', () => {
    TestBed.configureTestingModule({ providers: [providePlaylists()] });
    const [entry] = TestBed.inject(HOME_MODE_ENTRIES);

    expect(entry.leadsWhenChallengesDone?.()).toBe(false);
    playlistsTileShown.set(true);
    expect(entry.leadsWhenChallengesDone?.()).toBe(true);
  });
});
