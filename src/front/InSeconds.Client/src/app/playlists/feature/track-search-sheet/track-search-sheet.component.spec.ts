import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { PREVIEW_AUDIO_FACTORY, PreviewAudio } from '../../../core/audio-preview/audio-preview.player';
import { flushMicrotasks } from '../../../core/testing/settle';
import { FakePlaylistsApi, provideFakePlaylistsApi } from '../../data-access/testing/fake-playlists-api';
import { SearchHit } from '../../domain/challenge';
import { TrackSearchData, TrackSearchSheetComponent } from './track-search-sheet.component';

describe('TrackSearchSheetComponent', () => {
  const HITS: SearchHit[] = [
    { deezerTrackId: 1, artist: 'Daft Punk', title: 'Contact', previewUrl: 'https://cdn.dzcdn.net/1.mp3' },
    { deezerTrackId: 2, artist: 'Daft Punk', title: 'Contact (Radio Edit)', previewUrl: 'https://cdn.dzcdn.net/2.mp3' },
  ];
  const DATA: TrackSearchData = { code: 'ABCD2345', lost: { artist: 'Daft Punk', title: 'Contact' } };

  function render() {
    const api = new FakePlaylistsApi();
    api.searchOutcome = { kind: 'ok', hits: HITS };
    const closed: unknown[] = [];
    const played: string[] = [];
    const audio = (url: string): PreviewAudio => ({
      paused: true, currentTime: 0, duration: 30, onended: null,
      play: () => { played.push(url); return Promise.resolve(); }, pause: () => undefined,
    });
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(), provideFakePlaylistsApi(api), { provide: DIALOG_DATA, useValue: DATA },
        { provide: DialogRef, useValue: { close: (value: unknown) => closed.push(value), containerInstance: null } },
        { provide: PREVIEW_AUDIO_FACTORY, useValue: audio },
      ],
    });
    const fixture = TestBed.createComponent(TrackSearchSheetComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const settle = async () => { await flushMicrotasks(); await fixture.whenStable(); fixture.detectChanges(); };
    return { api, el, settle, closed, played };
  }

  it('cherche d\'office « Artiste Titre » et liste les résultats jouables, sans pochette', async () => {
    const { api, el, settle } = render();
    await settle();

    expect(api.calls).toEqual(['search:ABCD2345:Daft Punk Contact']);
    expect(el.querySelectorAll('[data-testid="lost-hit"]')).toHaveLength(2);
    expect(el.querySelector('img')).toBeNull();
  });

  it('une recherche modifiée repart avec le nouveau texte', async () => {
    const { api, el, settle } = render();
    await settle();

    const input = el.querySelector<HTMLInputElement>('[data-testid="lost-query"]')!;
    input.value = 'Contact radio';
    input.dispatchEvent(new Event('input'));
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await settle();

    expect(api.calls).toEqual(['search:ABCD2345:Daft Punk Contact', 'search:ABCD2345:Contact radio']);
  });

  it('▶ joue l\'extrait du résultat', async () => {
    const { el, settle, played } = render();
    await settle();

    el.querySelectorAll<HTMLElement>('[data-testid="lost-listen"] button')[1].click();
    await settle();

    expect(played).toEqual(['https://cdn.dzcdn.net/2.mp3']);
  });

  it('« Ajouter » envoie le morceau avec le perdu qu\'il remplace, puis ferme sur true', async () => {
    const { api, el, settle, closed } = render();
    await settle();

    el.querySelectorAll<HTMLElement>('[data-testid="lost-add"]')[0].click();
    await settle();

    expect(api.calls).toContain('add:ABCD2345:1:Daft Punk - Contact');
    expect(closed).toEqual([true]);
  });

  it('un refus d\'ajout se dit sans fermer', async () => {
    const { api, el, settle, closed } = render();
    api.addOutcome = { kind: 'track_not_playable' };
    await settle();

    el.querySelectorAll<HTMLElement>('[data-testid="lost-add"]')[0].click();
    await settle();

    expect(closed).toEqual([]);
    expect(el.querySelector('[data-testid="lost-error"]')?.textContent).toContain('errors.playlists.track_not_playable');
  });

  it('une panne de Deezer se dit, un résultat vide aussi', async () => {
    const { api, el, settle } = render();
    await settle();
    api.searchOutcome = { kind: 'deezer_unavailable' };
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await settle();
    expect(el.querySelector('[data-testid="lost-error"]')?.textContent).toContain('errors.playlists.deezer_unavailable');

    api.searchOutcome = { kind: 'ok', hits: [] };
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await settle();
    expect(el.querySelector('[data-testid="lost-empty"]')).not.toBeNull();
  });
});
