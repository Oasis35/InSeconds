import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { AudioPreviewPlayer, PREVIEW_AUDIO_FACTORY, PreviewAudio } from '../../../../core/audio-preview/audio-preview.player';
import { flushMicrotasks } from '../../../../core/testing/settle';
import { CandidatesStore } from '../../../data-access/candidates.store';
import { candidate } from '../../../data-access/testing/fake-catalogue-api';
import { ArtistTracksState, Candidate } from '../../../domain/candidates';
import { CandidateArtistDialogComponent } from './candidate-artist-dialog.component';

class FakeAudio implements PreviewAudio {
  paused = true; currentTime = 0; duration = 30; onended = null;
  play() { this.paused = false; return Promise.resolve(); }
  pause() { this.paused = true; }
}

describe('CandidateArtistDialogComponent', () => {
  async function render(candidates: Candidate[], previewUrl: string | null = 'https://cdn/extrait.mp3') {
    const close = vi.fn();
    const list = signal(candidates);
    const store = {
      candidates: list, busy: signal(false), artistTracks: signal(new Map<number, ArtistTracksState>()),
      previewUrl: vi.fn(async () => previewUrl), artistPreviewUrl: vi.fn(async () => previewUrl), loadArtistTracks: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(), AudioPreviewPlayer,
        { provide: PREVIEW_AUDIO_FACTORY, useValue: () => new FakeAudio() },
        { provide: CandidatesStore, useValue: store },
        { provide: DialogRef, useValue: { close } },
        { provide: DIALOG_DATA, useValue: { candidateId: 1 } },
      ],
    });
    const fixture = TestBed.createComponent(CandidateArtistDialogComponent);
    const settle = async () => { await fixture.whenStable(); await flushMicrotasks(); fixture.detectChanges(); };
    await settle();
    const el = fixture.nativeElement as HTMLElement;
    const q = <T extends HTMLElement>(testid: string) => el.querySelector<T>(`[data-testid="${testid}"]`)!;
    return { el, q, close, store, list, settle, player: TestBed.inject(AudioPreviewPlayer) };
  }

  it('ferme en rendant l\'action choisie', async () => {
    const { q, close } = await render([candidate({ id: 1 })]);
    q('artist-dialog-add').click();
    q('artist-dialog-dismiss').click();
    expect(close.mock.calls).toEqual([['add'], ['dismiss']]);
  });

  it('grise « Ajouter » pour un candidat qu\'on ne peut pas ajouter', async () => {
    const { q } = await render([candidate({ id: 1, inCatalogue: true })]);
    expect(q<HTMLButtonElement>('artist-dialog-add').disabled).toBe(true);
  });

  it('sans action pour un écarté', async () => {
    const { el } = await render([candidate({ id: 1, isDismissed: true })]);
    expect(el.querySelector('[data-testid="artist-dialog-add"]')).toBeNull();
  });

  it('écoute le candidat, et dit un extrait introuvable', async () => {
    const ok = await render([candidate({ id: 1 })]);
    ok.q('artist-dialog-listen').click();
    await ok.settle();
    expect(ok.player.playing()).toBe(true);

    TestBed.resetTestingModule();
    const ko = await render([candidate({ id: 1 })], null);
    ko.q('artist-dialog-listen').click();
    await ko.settle();
    expect(ko.el.textContent).toContain('admin.candidates.listenFailed');
  });

  it('se ferme si le candidat quitte la liste', async () => {
    const { list, close, settle } = await render([candidate({ id: 1 })]);
    list.set([]);
    await settle();
    expect(close).toHaveBeenCalled();
  });
});
