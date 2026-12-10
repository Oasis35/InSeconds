import { CreatedChallenge } from '../../domain/challenge';
import { CreateOutcome, PlaylistsApi } from '../playlists.api';

export const CHALLENGE: CreatedChallenge = {
  code: 'ABCD2345', title: 'Road trip été 2019', coverUrl: 'https://cdn-images.dzcdn.net/images/playlist/abc/250x250-000000-80-0-0.jpg',
  playableTracks: 42, seenTracks: 5, smallPlaylist: false, sourceTracks: null, sourceCapped: false,
};

/** Un faux adaptateur de l'API Playlists : il rend, dans l'ordre, ce qu'on lui a posé (puis un défi par défaut) et note les appels. */
export class FakePlaylistsApi {
  outcomes: CreateOutcome[] = [];
  readonly calls: string[] = [];
  /** Si posée, résout la prochaine demande à la main (pour voir l'état « en cours »). */
  hold: Promise<void> | null = null;

  create(playlist: string): Promise<CreateOutcome> {
    this.calls.push(`create:${playlist.trim()}`);
    return this.next();
  }

  redraw(code: string): Promise<CreateOutcome> {
    this.calls.push(`redraw:${code}`);
    return this.next();
  }

  private async next(): Promise<CreateOutcome> {
    if (this.hold) await this.hold;
    return this.outcomes.shift() ?? { kind: 'ok', challenge: CHALLENGE };
  }
}

export const provideFakePlaylistsApi = (fake: FakePlaylistsApi) => ({ provide: PlaylistsApi, useValue: fake });
