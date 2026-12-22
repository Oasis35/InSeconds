import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { AudioPreviewPlayer, PREVIEW_AUDIO_FACTORY, PreviewAudio } from '../../../core/audio-preview/audio-preview.player';
import { ModalService } from '../../../ui/modal/modal.service';
import { FakeCatalogueApi, fakeCatalogueApi, problem, provideCatalogueApiFake } from '../../data-access/testing/fake-catalogue-api';
import { FakeAdminSubstitutionsApi, adminSubstitution, fakeAdminSubstitutionsApi, provideAdminSubstitutionsApiFake, substitutionPage } from '../../data-access/testing/fake-admin-substitutions-api';
import { AdminSubstitution } from '../../domain/admin-substitution';
import { SubstitutionsPage } from './substitutions.page';

class FakeAudio implements PreviewAudio {
  paused = true; currentTime = 0; duration = 30; onended = null;
  readonly play = vi.fn(() => { this.paused = false; return Promise.resolve(); });
  readonly pause = vi.fn(() => { this.paused = true; });
}

describe('SubstitutionsPage', () => {
  const close = adminSubstitution({ id: 1 });
  const same = adminSubstitution({ id: 2, originalDeezerTrackId: 21, replacementDeezerTrackId: 22, kind: 'same_isrc', gapSeconds: 0, reasons: [], replacementArtist: 'Kavinsky', replacementTitle: 'Nightcall' });

  let api: FakeAdminSubstitutionsApi;
  let catalogue: FakeCatalogueApi;
  let modal: { confirm: ReturnType<typeof vi.fn>; open: ReturnType<typeof vi.fn> };

  async function render(options: { items?: AdminSubstitution[]; api?: Partial<FakeAdminSubstitutionsApi>; counts?: Partial<ReturnType<typeof substitutionPage>['counts']> } = {}) {
    const items = options.items ?? [close, same];
    api = fakeAdminSubstitutionsApi({ list: vi.fn(async () => substitutionPage(items, { counts: { toReview: items.length, reviewed: 3, rejected: 0, chosen: 0, closeVersions: 1, ...options.counts } })), ...options.api });
    catalogue = fakeCatalogueApi({ findPreviewUrl: vi.fn(async () => 'https://cdn.example/preview.mp3') });
    modal = { confirm: vi.fn(async () => true), open: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(), provideAdminSubstitutionsApiFake(api), provideCatalogueApiFake(catalogue),
        { provide: PREVIEW_AUDIO_FACTORY, useValue: () => new FakeAudio() }, { provide: ModalService, useValue: modal },
      ],
    });
    const fixture = TestBed.createComponent(SubstitutionsPage);
    const element = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      await fixture.whenStable();
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      fixture.detectChanges();
    };
    fixture.detectChanges();
    await settle();
    const cards = () => element.querySelectorAll('[data-testid="substitution"]');
    const click = async (selector: string, index = 0) => {
      (element.querySelectorAll(selector)[index] as HTMLElement).click();
      await settle();
    };
    return { fixture, element, settle, cards, click, player: fixture.debugElement.injector.get(AudioPreviewPlayer) };
  }

  it('lit la liste à l\'ouverture et montre une carte par remplacement', async () => {
    const { cards } = await render();

    expect(api.list).toHaveBeenCalledTimes(1);
    expect(cards()).toHaveLength(2);
  });

  it('aucun remplacement : un état vide', async () => {
    const { element } = await render({ items: [] });

    expect(element.querySelector('[data-testid="admin-empty-state"]')).not.toBeNull();
  });

  it('un échec de lecture se montre, « Réessayer » relit', async () => {
    const { element, click } = await render({ api: { list: vi.fn().mockRejectedValueOnce(problem(500, 'internal')).mockResolvedValue(substitutionPage([close])) } });

    expect(element.querySelector('[data-testid="admin-load-error"]')).not.toBeNull();
    await click('[data-testid="admin-load-error"] button');

    expect(api.list).toHaveBeenCalledTimes(2);
  });

  it('un compteur est un filtre : « Relus » relit avec cette vue', async () => {
    const { click, element } = await render();
    const chips = Array.from(element.querySelectorAll('[data-testid="view-chip"]'));
    const reviewed = chips.findIndex(c => c.textContent?.includes('reviewed'));

    await click('[data-testid="view-chip"]', reviewed);

    expect(api.list).toHaveBeenLastCalledWith(expect.objectContaining({ view: 'reviewed' }), 1, 30);
  });

  it('« Versions proches » et l\'échantillon posent leur filtre', async () => {
    const { click } = await render();

    await click('[data-testid="close-chip"]');
    expect(api.list).toHaveBeenLastCalledWith(expect.objectContaining({ closeOnly: true }), 1, 30);

    await click('[data-testid="sample-button"]');
    expect(api.list).toHaveBeenLastCalledWith(expect.objectContaining({ sample: true }), 1, 30);
  });

  it('le ▶ joue l\'extrait du remplaçant, retrouvé par son identifiant Deezer', async () => {
    const { click, player } = await render();

    await click('[data-testid="listen-substitution"]');

    expect(catalogue.findPreviewUrl).toHaveBeenCalledWith({ artist: 'Asaf Avidan', title: 'One Day (Remix)', deezerTrackId: 12 });
    expect(player.playing()).toBe(true);
  });

  it('un extrait introuvable chez Deezer : le bouton le dit', async () => {
    const { click, element } = await render();
    catalogue.findPreviewUrl.mockResolvedValue(null);

    await click('[data-testid="listen-substitution"]');

    expect(element.querySelector('[data-testid="listen-substitution"]')?.getAttribute('data-state')).toBe('failed');
  });

  it('« C\'est bon » décide tout de suite, « Refuser » demande confirmation d\'abord', async () => {
    const { click } = await render();

    await click('[data-testid="confirm-substitution"]');
    expect(api.confirm).toHaveBeenCalledWith(1);

    await click('[data-testid="reject-substitution"]');
    expect(modal.confirm).toHaveBeenCalledTimes(1);
    expect(api.reject).toHaveBeenCalledWith(1);
  });

  it('un refus se rétablit', async () => {
    const { click } = await render({ items: [adminSubstitution({ id: 7, rejected: true })] });

    await click('[data-testid="restore-substitution"]');

    expect(api.restore).toHaveBeenCalledWith(7);
  });

  it('la pagination apparaît au-delà d\'une page et change de page', async () => {
    const { click, element } = await render({ api: { list: vi.fn(async () => substitutionPage([close, same], { total: 65 })) } });

    expect(element.querySelector('[data-testid="page-indicator"]')?.textContent).toContain('1 / 3');
    await click('[data-testid="next-page"]');

    expect(api.list).toHaveBeenLastCalledWith(expect.anything(), 2, 30);
  });

  it('pas de pagination quand tout tient en une page', async () => {
    const { element } = await render();

    expect(element.querySelector('[data-testid="page-indicator"]')).toBeNull();
  });

  it('un compteur à zéro disparaît, « À relire » reste toujours', async () => {
    const { element } = await render({ counts: { reviewed: 0, closeVersions: 0 } });

    const labels = Array.from(element.querySelectorAll('[data-testid="view-chip"]')).map(c => c.textContent);
    expect(labels).toHaveLength(1);
    expect(labels[0]).toContain('toReview');
    expect(element.querySelector('[data-testid="close-chip"]')).toBeNull();
  });

  it('l\'échantillon grise la recherche, cache « versions proches » et dit ce qu\'il ignore', async () => {
    const { click, element } = await render();

    await click('[data-testid="sample-button"]');

    expect(element.querySelector('[data-testid="sample-note"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="close-chip"]')).toBeNull();
    expect((element.querySelector('#substitutions-filter-text') as HTMLInputElement).disabled).toBe(true);
  });

  it('le son s\'arrête quand la ligne écoutée quitte la liste', async () => {
    const { click, player } = await render({ api: { list: vi.fn().mockResolvedValueOnce(substitutionPage([close, same])).mockResolvedValue(substitutionPage([same])) } });
    await click('[data-testid="listen-substitution"]');
    expect(player.playing()).toBe(true);

    await click('[data-testid="confirm-substitution"]');

    expect(player.playing()).toBe(false);
    expect(player.key()).toBeNull();
  });

  it('« Changer » ouvre la fenêtre centrée avec la ligne, et coupe le son', async () => {
    const { click, player } = await render();
    await click('[data-testid="listen-substitution"]');
    modal.open = vi.fn();

    await click('[data-testid="change-substitution"]');

    expect(modal.open).toHaveBeenCalledTimes(1);
    expect(modal.open.mock.calls[0][1]).toMatchObject({ data: expect.objectContaining({ id: 1 }) });
    expect(player.playing()).toBe(false);
  });

  it('un refus annulé ne change rien', async () => {
    const { click } = await render();
    modal.confirm.mockResolvedValue(false);

    await click('[data-testid="reject-substitution"]');

    expect(api.reject).not.toHaveBeenCalled();
  });

  it('un refus de l\'API se lit au-dessus de la liste', async () => {
    const { click, element } = await render({ api: { confirm: vi.fn().mockRejectedValue(problem(409, 'catalogue.substitution_not_active')) } });

    await click('[data-testid="confirm-substitution"]');

    expect(element.querySelector('[data-testid="substitutions-action-error"]')).not.toBeNull();
  });
});
