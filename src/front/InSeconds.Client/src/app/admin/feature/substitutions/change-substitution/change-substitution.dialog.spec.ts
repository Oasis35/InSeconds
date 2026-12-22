import { TestBed } from '@angular/core/testing';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { provideTranslateService } from '@ngx-translate/core';
import { AudioPreviewPlayer, PREVIEW_AUDIO_FACTORY, PreviewAudio } from '../../../../core/audio-preview/audio-preview.player';
import { flushMicrotasks } from '../../../../core/testing/settle';
import { AdminSubstitutionsStore } from '../../../data-access/substitutions.store';
import { DeezerResult } from '../../../domain/pool-track';
import { FakeCatalogueApi, deezerResult, fakeCatalogueApi, problem, provideCatalogueApiFake } from '../../../data-access/testing/fake-catalogue-api';
import { adminSubstitution, fakeAdminSubstitutionsApi, provideAdminSubstitutionsApiFake } from '../../../data-access/testing/fake-admin-substitutions-api';
import { ChangeSubstitutionDialog } from './change-substitution.dialog';

class FakeAudio implements PreviewAudio {
  paused = true; currentTime = 0; duration = 30; onended = null;
  readonly play = vi.fn(() => { this.paused = false; return Promise.resolve(); });
  readonly pause = vi.fn(() => { this.paused = true; });
}

describe('ChangeSubstitutionDialog', () => {
  const item = adminSubstitution({ id: 4, originalDeezerTrackId: 11, originalArtist: 'Queen', originalTitle: 'Under Pressure' });
  const withPreview = deezerResult({ deezerTrackId: 21, artist: 'Queen', title: 'Under Pressure (Remastered)', previewUrl: 'https://cdn.example/a.mp3' });
  const withoutPreview = deezerResult({ deezerTrackId: 22, previewUrl: null });
  const original = deezerResult({ deezerTrackId: 11, previewUrl: 'https://cdn.example/o.mp3' });

  let catalogue: FakeCatalogueApi;
  let dialog: { close: ReturnType<typeof vi.fn> };
  let replace: ReturnType<typeof vi.fn<(id: number, deezerTrackId: number) => Promise<void>>>;

  async function open(overrides: Partial<FakeCatalogueApi> = {}, replaceImpl?: () => Promise<void>) {
    catalogue = fakeCatalogueApi({ searchDeezer: vi.fn(async () => [withPreview, withoutPreview, original]), ...overrides });
    dialog = { close: vi.fn() };
    replace = vi.fn<(id: number, deezerTrackId: number) => Promise<void>>(replaceImpl ?? (() => Promise.resolve()));
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(), AdminSubstitutionsStore, AudioPreviewPlayer, provideCatalogueApiFake(catalogue),
        provideAdminSubstitutionsApiFake(fakeAdminSubstitutionsApi({ replace })),
        { provide: PREVIEW_AUDIO_FACTORY, useValue: () => new FakeAudio() },
        { provide: DIALOG_DATA, useValue: item }, { provide: DialogRef, useValue: dialog },
      ],
    });
    const fixture = TestBed.createComponent(ChangeSubstitutionDialog);
    fixture.detectChanges();
    await fixture.whenStable();
    await flushMicrotasks();
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const click = async (selector: string) => {
      (element.querySelector(selector) as HTMLElement).click();
      await fixture.whenStable();
      await flushMicrotasks();
      fixture.detectChanges();
    };
    return { fixture, element, click, player: fixture.debugElement.injector.get(AudioPreviewPlayer) };
  }

  it('cherche « artiste titre » de l\'original, et ne propose que les versions avec extrait, jamais l\'original', async () => {
    const { element } = await open();

    expect(catalogue.searchDeezer).toHaveBeenCalledWith('Queen Under Pressure');
    const rows = element.querySelectorAll('[data-testid="change-result"]');
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain('Under Pressure (Remastered)');
  });

  it('aucun résultat avec extrait : le dit', async () => {
    const { element } = await open({ searchDeezer: vi.fn(async () => [withoutPreview]) });

    expect(element.querySelector('[data-testid="change-empty"]')).not.toBeNull();
  });

  it('une recherche en échec se lit', async () => {
    const { element } = await open({ searchDeezer: vi.fn().mockRejectedValue(problem(503, 'catalogue.deezer_unavailable')) });

    expect(element.querySelector('[data-testid="change-search-error"]')).not.toBeNull();
  });

  it('le ▶ joue l\'extrait du résultat, un second clic met en pause', async () => {
    const { click, player } = await open();

    await click('[data-testid="change-listen"]');
    expect(player.playing()).toBe(true);
    expect(player.url()).toBe('https://cdn.example/a.mp3');

    await click('[data-testid="change-listen"]');
    expect(player.playing()).toBe(false);
  });

  it('« Choisir » pose le remplaçant et ferme la fenêtre', async () => {
    const { click } = await open();

    await click('[data-testid="change-choose"]');

    expect(replace).toHaveBeenCalledWith(4, 21);
    expect(dialog.close).toHaveBeenCalledWith(true);
  });

  it('un refus de l\'API reste dans la fenêtre, qui ne se ferme pas', async () => {
    const { click, element } = await open({}, () => Promise.reject(problem(422, 'catalogue.substitution_replacement_unplayable')));

    await click('[data-testid="change-choose"]');

    expect(element.querySelector('[data-testid="change-error"]')).not.toBeNull();
    expect(dialog.close).not.toHaveBeenCalled();
  });

  it('détruire la fenêtre (Échap, croix, fond) arrête le son', async () => {
    const { fixture, click, player } = await open();
    await click('[data-testid="change-listen"]');
    expect(player.playing()).toBe(true);

    fixture.destroy();

    expect(player.playing()).toBe(false);
    expect(player.key()).toBeNull();
  });

  it('une recherche ancienne qui arrive après la récente n\'écrit rien', async () => {
    let releaseFirst!: (value: DeezerResult[]) => void;
    const slow = new Promise<DeezerResult[]>(resolve => { releaseFirst = resolve; });
    const search = vi.fn<(query: string) => Promise<DeezerResult[]>>().mockReturnValueOnce(slow).mockResolvedValue([withPreview]);
    const { fixture, element, click } = await open({ searchDeezer: search });

    await click('[data-testid="change-search"]');
    releaseFirst([deezerResult({ deezerTrackId: 99, title: 'Trop tard', previewUrl: 'https://cdn.example/late.mp3' })]);
    await fixture.whenStable();
    await flushMicrotasks();
    fixture.detectChanges();

    expect(element.textContent).toContain('Under Pressure (Remastered)');
    expect(element.textContent).not.toContain('Trop tard');
  });

  it('« Annuler » ferme sans rien poser', async () => {
    const { click } = await open();

    await click('[data-testid="change-cancel"]');

    expect(dialog.close).toHaveBeenCalledWith(false);
    expect(replace).not.toHaveBeenCalled();
  });
});
