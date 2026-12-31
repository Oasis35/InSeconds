import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { candidate } from '../../../data-access/testing/fake-catalogue-api';
import { ArtistTrack, ArtistTracksState } from '../../../domain/candidates';
import { CandidateArtistTracksComponent } from './candidate-artist-tracks.component';

const track = (overrides: Partial<ArtistTrack> = {}): ArtistTrack => ({
  id: 1, deezerTrackId: 101, artist: 'Stromae', title: 'Alors on danse', releaseYear: 2009, match: null, inSas: false, usageCount: 0,
  lastUsedDate: null, ...overrides,
});

describe('CandidateArtistTracksComponent', () => {
  function render(state: ArtistTracksState | null, inputs: Record<string, unknown> = {}) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(CandidateArtistTracksComponent);
    fixture.componentRef.setInput('candidate', candidate({ id: 9, artistPoolTrackCount: 4 }));
    fixture.componentRef.setInput('state', state);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    const listened: number[] = [];
    let retried = 0;
    fixture.componentInstance.listen.subscribe(t => listened.push(t.id));
    fixture.componentInstance.needed.subscribe(() => retried++);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const rows = () => Array.from(el.querySelectorAll<HTMLElement>('[data-testid="artist-track"]'));
    return { el, fixture, rows, listened, retried: () => retried };
  }

  it('dit « chargement » tant que la liste n\'est pas lue', () => {
    const { el, rows } = render(null);
    expect(el.textContent).toContain('admin.candidates.artist.loading');
    expect(rows()).toHaveLength(0);
  });

  it('propose de réessayer après un échec', () => {
    const { el, retried } = render({ status: 'error', tracks: [] });
    el.querySelector<HTMLButtonElement>('[data-testid="artist-tracks-retry"]')!.click();
    expect(retried()).toBe(1);
  });

  it('demande la liste dès qu\'il s\'affiche sans l\'avoir, et pas quand il l\'a', () => {
    expect(render(null).retried()).toBe(1);
    TestBed.resetTestingModule();
    expect(render({ status: 'ready', tracks: [] }).retried()).toBe(0);
  });

  it('encadre le morceau proche et dit pourquoi, et date le dernier défi', () => {
    const { rows } = render({ status: 'ready', tracks: [
      track({ id: 1, match: 'title' }),
      track({ id: 2, title: 'Papaoutai', lastUsedDate: '2026-11-12', usageCount: 1 }),
      track({ id: 3, title: 'Formidable', inSas: true, match: 'recording' }),
      track({ id: 4, title: 'Tous les mêmes', usageCount: 2 }),
    ] });

    expect(rows()[0].style.border).toContain('--color-warn');
    expect(rows()[0].textContent).toContain('admin.candidates.artist.sameTitle');
    expect(rows()[0].textContent).toContain('admin.candidates.artist.neverUsed');
    expect(rows()[1].style.border).toContain('transparent');
    expect(rows()[1].textContent).toContain('admin.candidates.artist.lastUsed');
    expect(rows()[2].textContent).toContain('admin.candidates.artist.inSas');
    expect(rows()[2].textContent).toContain('admin.candidates.artist.sameRecording');
    expect(rows()[3].textContent).toContain('admin.candidates.artist.used');
  });

  it('montre cinq morceaux, puis tous sur « Voir tout »', () => {
    const { el, fixture, rows } = render({ status: 'ready', tracks: Array.from({ length: 7 }, (_, i) => track({ id: i + 1 })) });
    expect(rows()).toHaveLength(5);

    el.querySelector<HTMLButtonElement>('[data-testid="artist-tracks-all"]')!.click();
    fixture.detectChanges();

    expect(rows()).toHaveLength(7);
    expect(el.querySelector('[data-testid="artist-tracks-all"]')).toBeNull();
  });

  it('émet l\'écoute, montre la pause sur le morceau écouté et dit un extrait illisible', () => {
    const { rows, listened } = render({ status: 'ready', tracks: [track({ id: 1 }), track({ id: 2 })] },
      { activeKey: 'artist:t1', playing: true, failedKey: 'artist:t2' });
    const buttons = rows().map(r => r.querySelector<HTMLButtonElement>('[data-testid="artist-track-listen"]')!);

    expect(buttons[0].textContent).toContain('❚❚');
    expect(rows()[1].textContent).toContain('admin.candidates.listenFailed');
    buttons[1].click();
    expect(listened).toEqual([2]);
  });
});
