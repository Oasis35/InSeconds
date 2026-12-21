import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { flushMicrotasks } from '../../../core/testing/settle';
import { ModalService } from '../../../ui/modal/modal.service';
import { FakePlaylistsApi, provideFakePlaylistsApi } from '../../data-access/testing/fake-playlists-api';
import { HandMadePool, replaceTrack, poolDiff } from '../../domain/challenge';
import { EditPlaylistPage } from './edit-playlist.page';

const POOL: HandMadePool = {
  title: 'Soirée',
  tracks: [1, 2, 3, 4, 5, 6].map(i => ({ deezerTrackId: i, artist: `Artiste ${i}`, title: `Titre ${i}`, silent: i === 6 })),
};

describe('EditPlaylistPage', () => {
  async function render(pool: HandMadePool | null = POOL, confirm = true) {
    const api = new FakePlaylistsApi();
    api.poolOutcome = pool;
    const navigated: string[] = [];
    TestBed.configureTestingModule({
      providers: [provideTranslateService(), provideFakePlaylistsApi(api),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => 'ABCD2345' } } } },
        { provide: Router, useValue: { navigateByUrl: (url: string) => { navigated.push(url); return Promise.resolve(true); } } },
        { provide: ModalService, useValue: { confirm: () => Promise.resolve(confirm) } }],
    });
    const fixture = TestBed.createComponent(EditPlaylistPage);
    fixture.detectChanges();
    const settle = async () => { await flushMicrotasks(); await fixture.whenStable(); fixture.detectChanges(); };
    await settle();
    const el = fixture.nativeElement as HTMLElement;
    const all = (id: string) => [...el.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
    const click = async (id: string, index = 0) => { all(id)[index].click(); await settle(); };
    return { api, el, all, click, settle, navigated };
  }

  it('montre la liste, les titres sans extrait en ambre avec « Remplacer », et le décompte', async () => {
    const { all, el } = await render();

    expect(all('edit-track')).toHaveLength(6);
    expect(all('edit-track')[5].dataset['silent']).toBe('true');
    expect(all('edit-replace')).toHaveLength(1);
    expect(el.querySelector('[data-testid="edit-silent-note"]')).not.toBeNull();
    expect((el.querySelector('[data-testid="edit-save"]') as HTMLButtonElement).disabled).toBe(true);
  });

  it('retirer un titre active « Enregistrer » et envoie la liste entière, puis revient à « Tes playlists »', async () => {
    const { api, click, navigated } = await render();

    await click('edit-remove', 0);
    await click('edit-save');

    expect(api.calls).toContain('edit:ABCD2345:Soirée:2,3,4,5,6');
    expect(navigated).toEqual(['/playlists/new']);
  });

  it('sous 5 titres, on ne peut pas enregistrer', async () => {
    const { all, click } = await render();

    await click('edit-remove', 0);
    await click('edit-remove', 0);

    expect((all('edit-save')[0] as HTMLButtonElement).disabled).toBe(true);
  });

  it('un refus garde la liste et le dit', async () => {
    const { api, all, click, el } = await render();
    api.editOutcome = { kind: 'deezer_unavailable' };

    await click('edit-remove', 5);
    await click('edit-save');

    expect(el.querySelector('[data-testid="edit-error"]')).not.toBeNull();
    expect(all('edit-track')).toHaveLength(5);
  });

  it('retour : sans changement tout de suite, avec changement seulement après confirmation', async () => {
    const stay = await render(POOL, false);
    await stay.click('edit-remove', 0);
    await stay.click('edit-back');
    expect(stay.navigated).toEqual([]);

    TestBed.resetTestingModule();
    const leave = await render(POOL, true);
    await leave.click('edit-back');
    expect(leave.navigated).toEqual(['/playlists/new']);
  });

  it('une playlist illisible dit l\'échec', async () => {
    const { el } = await render(null);

    expect(el.querySelector('[data-testid="edit-failed"]')).not.toBeNull();
  });

  it('remplacer écrase le titre muet par le choisi, à la même place, sans doublon', () => {
    const hit = { deezerTrackId: 99, artist: 'A', title: 'T', previewUrl: 'x' };
    const next = replaceTrack(POOL.tracks, 6, hit);

    expect(next.map(t => t.deezerTrackId)).toEqual([1, 2, 3, 4, 5, 99]);
    expect(next[5].silent).toBe(false);
    expect(replaceTrack(POOL.tracks, 6, { ...hit, deezerTrackId: 2 })).toBe(POOL.tracks);
    expect(poolDiff(POOL.tracks, next)).toEqual({ added: 1, removed: 1 });
  });
});
