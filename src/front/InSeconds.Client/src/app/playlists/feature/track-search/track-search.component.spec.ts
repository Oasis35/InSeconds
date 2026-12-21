import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { PREVIEW_AUDIO_FACTORY, PreviewAudio } from '../../../core/audio-preview/audio-preview.player';
import { flushMicrotasks } from '../../../core/testing/settle';
import { FakePlaylistsApi, provideFakePlaylistsApi } from '../../data-access/testing/fake-playlists-api';
import { SearchHit } from '../../domain/challenge';
import { TrackSearchComponent } from './track-search.component';

describe('TrackSearchComponent', () => {
  const hits: SearchHit[] = [1, 2, 3].map(i => ({ deezerTrackId: i, artist: `Artiste ${i}`, title: `Titre ${i}`, previewUrl: `https://cdn.dzcdn.net/${i}.mp3` }));

  function render(inputs: Record<string, unknown> = {}) {
    const api = new FakePlaylistsApi();
    api.tracksOutcome = { kind: 'ok', hits };
    const audio = (): PreviewAudio => ({ paused: true, currentTime: 0, duration: 30, onended: null, play: () => Promise.resolve(), pause: () => undefined });
    TestBed.configureTestingModule({ providers: [provideTranslateService(), provideFakePlaylistsApi(api), { provide: PREVIEW_AUDIO_FACTORY, useValue: audio }] });
    const fixture = TestBed.createComponent(TrackSearchComponent);
    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
    const picked: SearchHit[] = [];
    fixture.componentInstance.picked.subscribe(h => picked.push(h));
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const settle = async () => { await flushMicrotasks(); await fixture.whenStable(); fixture.detectChanges(); };
    return { api, el, picked, settle };
  }

  it('cherche tout de suite le texte de départ et liste les résultats sans pochette', async () => {
    const { api, el, settle } = render({ initialQuery: 'Daft Punk Aerodynamic' });
    await settle();

    expect(api.calls).toEqual(['tracks:Daft Punk Aerodynamic']);
    expect(el.querySelectorAll('[data-testid="search-hit"]')).toHaveLength(3);
    expect(el.querySelector('img')).toBeNull();
  });

  it('sans texte de départ ne cherche pas ; « Choisir » émet le morceau, un morceau déjà là montre « ✓ Ajouté »', async () => {
    const { api, el, picked, settle } = render({ excluded: new Set([2]), actionLabel: 'playlists.edit.replace.pick' });
    expect(api.calls).toEqual([]);

    const input = el.querySelector<HTMLInputElement>('[data-testid="search-query"]')!;
    input.value = 'daft';
    input.dispatchEvent(new Event('input'));
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await settle();
    el.querySelectorAll<HTMLButtonElement>('[data-testid="search-pick"]')[0].click();

    expect(el.querySelectorAll('[data-testid="search-pick"]')).toHaveLength(2);
    expect(el.querySelectorAll('[data-testid="search-added"]')).toHaveLength(1);
    expect(picked.map(h => h.deezerTrackId)).toEqual([1]);
  });

  it('une panne de recherche se dit', async () => {
    const { api, el, settle } = render({ initialQuery: 'daft' });
    await settle();
    api.tracksOutcome = { kind: 'deezer_unavailable' };
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await settle();

    expect(el.querySelector('[data-testid="search-error"]')).not.toBeNull();
  });
});
