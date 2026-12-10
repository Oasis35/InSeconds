import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { PREVIEW_AUDIO_FACTORY, PreviewAudio } from '../../../core/audio-preview/audio-preview.player';
import { flushMicrotasks } from '../../../core/testing/settle';
import { CHALLENGE, FakePlaylistsApi, provideFakePlaylistsApi } from '../../data-access/testing/fake-playlists-api';
import { CreatedChallenge, SearchHit } from '../../domain/challenge';
import { ComposePlaylistComponent } from './compose-playlist.component';

describe('ComposePlaylistComponent', () => {
  const hits = (n: number): SearchHit[] =>
    Array.from({ length: n }, (_, i) => ({ deezerTrackId: i + 1, artist: `Artiste ${i + 1}`, title: `Titre ${i + 1}`, previewUrl: `https://cdn.dzcdn.net/${i + 1}.mp3` }));

  function render(found = hits(6)) {
    const api = new FakePlaylistsApi();
    api.tracksOutcome = { kind: 'ok', hits: found };
    const played: string[] = [];
    const audio = (url: string): PreviewAudio => ({
      paused: true, currentTime: 0, duration: 30, onended: null,
      play: () => { played.push(url); return Promise.resolve(); }, pause: () => undefined,
    });
    TestBed.configureTestingModule({
      providers: [provideTranslateService(), provideFakePlaylistsApi(api), { provide: PREVIEW_AUDIO_FACTORY, useValue: audio }],
    });
    const fixture = TestBed.createComponent(ComposePlaylistComponent);
    const created: CreatedChallenge[] = [];
    let cancelled = 0;
    fixture.componentInstance.created.subscribe(c => created.push(c));
    fixture.componentInstance.cancelled.subscribe(() => cancelled++);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const settle = async () => { await flushMicrotasks(); await fixture.whenStable(); fixture.detectChanges(); };
    const all = (testid: string) => [...el.querySelectorAll<HTMLElement>(`[data-testid="${testid}"]`)];
    const click = async (testid: string, index = 0) => { all(testid)[index].click(); await settle(); };
    const type = async (testid: string, value: string) => {
      const input = el.querySelector<HTMLInputElement>(`[data-testid="${testid}"]`)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      await settle();
    };
    const search = async (query = 'daft') => {
      await type('compose-query', query);
      el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
      await settle();
    };
    const addTo = async (n: number) => { for (let i = 0; i < n; i++) await click('compose-add'); };
    return { api, el, settle, all, click, type, search, addTo, played, created, cancelled: () => cancelled };
  }

  it('cherche, liste les résultats jouables sans pochette et joue l\'extrait au ▶', async () => {
    const { api, el, all, settle, search, played } = render();

    await search('  daft ');
    all('compose-listen')[1].querySelector('button')!.click();
    await settle();

    expect(api.calls).toEqual(['tracks:daft']);
    expect(all('compose-hit')).toHaveLength(6);
    expect(el.querySelector('img')).toBeNull();
    expect(played).toEqual(['https://cdn.dzcdn.net/2.mp3']);
  });

  it('une requête d\'un seul caractère ne cherche rien', async () => {
    const { api, search } = render();

    await search('d');

    expect(api.calls).toEqual([]);
  });

  it('« Ajouter » remplit la sélection, « ✓ Ajouté » ne s\'ajoute pas deux fois, ✕ retire', async () => {
    const { el, all, click, search } = render();
    await search();

    await click('compose-add', 0);

    expect(all('compose-selected')).toHaveLength(1);
    expect(all('compose-added')).toHaveLength(1);
    expect(el.querySelector('[data-testid="compose-count"]')?.textContent).toContain('playlists.compose.count');
    expect(all('compose-add')).toHaveLength(5);

    await click('compose-remove');

    expect(all('compose-selected')).toHaveLength(0);
    expect(all('compose-add')).toHaveLength(6);
  });

  it('« Créer le défi » reste fermé sous 5 morceaux, le champ du nom n\'apparaît qu\'à 5', async () => {
    const { el, all, click, search, addTo } = render();
    await search();

    await addTo(4);

    expect(all('compose-create')[0].hasAttribute('disabled')).toBe(true);
    expect(el.querySelector('[data-testid="compose-title"]')).toBeNull();

    await click('compose-add');

    expect(all('compose-create')[0].hasAttribute('disabled')).toBe(false);
    expect(el.querySelector('[data-testid="compose-title"]')).not.toBeNull();
  });

  it('crée le défi avec les identifiants choisis et le nom, et l\'annonce', async () => {
    const { api, all, click, type, search, addTo, created } = render();
    await search();
    await addTo(5);

    await type('compose-title', ' Mes tubes ');
    await click('compose-create');

    expect(all('compose-create')[0].hasAttribute('disabled')).toBe(false);
    expect(api.calls).toContain('custom:Mes tubes:1,2,3,4,5');
    expect(created).toEqual([CHALLENGE]);
  });

  it('un refus du serveur reste sur l\'écran avec son message', async () => {
    const { api, el, click, search, addTo, created } = render();
    api.outcomes = [{ kind: 'track_not_playable' }];
    await search();
    await addTo(5);

    await click('compose-create');

    expect(created).toEqual([]);
    expect(el.querySelector('[data-testid="compose-error"]')?.textContent).toContain('errors.playlists.track_not_playable');
  });

  it('une panne de recherche se dit, sans résultat', async () => {
    const { api, el, all, search } = render();
    api.tracksOutcome = { kind: 'deezer_unavailable' };

    await search();

    expect(all('compose-hit')).toHaveLength(0);
    expect(el.querySelector('[data-testid="compose-error"]')?.textContent).toContain('errors.playlists.deezer_unavailable');
  });

  it('le plafond de 50 morceaux ferme « Ajouter »', async () => {
    const { all, search, addTo } = render(hits(51));
    await search();

    await addTo(50);

    expect(all('compose-selected')).toHaveLength(50);
    expect(all('compose-add')[0].hasAttribute('disabled')).toBe(true);
  });

  it('« Coller un lien plutôt » revient au formulaire', async () => {
    const { click, cancelled } = render();

    await click('compose-back');

    expect(cancelled()).toBe(1);
  });
});
