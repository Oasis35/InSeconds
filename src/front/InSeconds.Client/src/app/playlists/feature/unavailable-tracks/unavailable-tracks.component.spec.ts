import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { flushMicrotasks } from '../../../core/testing/settle';
import { ModalService } from '../../../ui/modal/modal.service';
import { FakePlaylistsApi, provideFakePlaylistsApi } from '../../data-access/testing/fake-playlists-api';
import { PlaylistKind } from '../../domain/my-playlists';
import { UNAVAILABLE_FIRST, UNAVAILABLE_MORE, UnavailableTrack, UnavailableTracks } from '../../domain/unavailable';
import { UnavailableTracksComponent } from './unavailable-tracks.component';

describe('UnavailableTracksComponent', () => {
  const tracks = (n: number, canFind = false): UnavailableTrack[] => Array.from({ length: n }, (_, i) => ({ artist: `Artiste ${i}`, title: `Titre ${i}`, canFind }));

  async function render(outcome: UnavailableTracks | null, added = true, kind: PlaylistKind = 'spotify') {
    const api = new FakePlaylistsApi();
    api.unavailableOutcome = outcome;
    const searches: unknown[] = [];
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(), provideFakePlaylistsApi(api),
        { provide: ModalService, useValue: { openSheet: (_c: unknown, options: { data: unknown }) => { searches.push(options.data); return { closed: of(added || undefined) }; } } },
      ],
    });
    const fixture = TestBed.createComponent(UnavailableTracksComponent);
    fixture.componentRef.setInput('code', 'ABCD2345');
    fixture.componentRef.setInput('kind', kind);
    const el = fixture.nativeElement as HTMLElement;
    const settle = async () => { await flushMicrotasks(); await fixture.whenStable(); fixture.detectChanges(); };
    fixture.detectChanges();
    await settle();
    const all = (testid: string) => el.querySelectorAll<HTMLElement>(`[data-testid="${testid}"]`);
    return { api, el, settle, all, searches };
  }

  it('au-delà de 10 % : la phrase, la raison et la liste par paquets', async () => {
    const { api, all, settle } = await render({ tracks: tracks(188), announcedTracks: 900, sourceCapped: false });

    expect(api.calls).toEqual(['unavailable:ABCD2345']);
    expect(all('unavailable-count')[0].textContent).toContain('playlists.unavailable.many');
    expect(all('unavailable-row')).toHaveLength(UNAVAILABLE_FIRST);
    expect(all('lost-find')).toHaveLength(0);
    expect(all('unavailable-find')).toHaveLength(0);

    all('unavailable-more')[0].click();
    await settle();
    expect(all('unavailable-row')).toHaveLength(UNAVAILABLE_FIRST + UNAVAILABLE_MORE);
  });

  it.each([['spotify', 'playlists.info.capped'], ['apple_music', 'playlists.info.cappedAppleMusic']] as const)('une playlist %s au maximum de son service dit sa limite', async (kind, key) => {
    const { all } = await render({ tracks: [], announcedTracks: 100, sourceCapped: true }, true, kind);

    expect(all('info-capped')[0].textContent).toBe(key);
  });

  it('le dernier paquet montré, « + N autres » disparaît', async () => {
    const { all, settle } = await render({ tracks: tracks(UNAVAILABLE_FIRST + 1), announcedTracks: 50, sourceCapped: false });

    expect(all('unavailable-more')[0].textContent).toContain('playlists.unavailable.moreOne');
    all('unavailable-more')[0].click();
    await settle();

    expect(all('unavailable-row')).toHaveLength(UNAVAILABLE_FIRST + 1);
    expect(all('unavailable-more')).toHaveLength(0);
  });

  it.each([
    ['peu d\'indisponibles', { tracks: tracks(2), announcedTracks: 50, sourceCapped: false }],
    ['une liste que le serveur n\'a pas sous la main', { tracks: null, announcedTracks: 50, sourceCapped: false }],
    ['une lecture en échec', null],
  ])('%s : rien', async (_name, outcome) => {
    const { el } = await render(outcome);

    expect(el.textContent.trim()).toBe('');
  });

  it('un perdu de Spotify se montre toujours, avec « Chercher » ; retrouvé, il quitte la liste', async () => {
    const lost = tracks(2, true);
    const { all, settle, searches } = await render({ tracks: lost, announcedTracks: 80, sourceCapped: false });
    expect(all('unavailable-row')).toHaveLength(2);
    expect(all('unavailable-find')).toHaveLength(1);
    expect(all('unavailable-count')[0].textContent).toContain('playlists.unavailable.lostMany');

    all('lost-find')[1].click();
    await settle();

    expect(searches).toEqual([{ code: 'ABCD2345', lost: { artist: 'Artiste 1', title: 'Titre 1' } }]);
    expect(all('unavailable-row')).toHaveLength(1);
    expect(all('unavailable-count')[0].textContent).toContain('playlists.unavailable.lostOne');
  });

  it('retrouver un titre ne fait pas disparaître les autres quand on repasse sous 10 %', async () => {
    const { all, settle } = await render({ tracks: [...tracks(1, true), ...tracks(10)], announcedTracks: 100, sourceCapped: false });

    all('lost-find')[0].click();
    await settle();

    expect(all('unavailable-row')).toHaveLength(10);
  });

  it('une recherche fermée sans ajout ne change rien', async () => {
    const { all, settle } = await render({ tracks: tracks(2, true), announcedTracks: 80, sourceCapped: false }, false);

    all('lost-find')[0].click();
    await settle();

    expect(all('unavailable-row')).toHaveLength(2);
  });

  it('Spotify au maximum de 100 titres : le dit, même sans titre indisponible', async () => {
    const { all } = await render({ tracks: [], announcedTracks: 100, sourceCapped: true });

    expect(all('info-capped')).toHaveLength(1);
    expect(all('unavailable-count')).toHaveLength(0);
  });
});
