import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { AudioPreviewPlayer, PREVIEW_AUDIO_FACTORY, PreviewAudio } from '../../../core/audio-preview/audio-preview.player';
import { flushMicrotasks } from '../../../core/testing/settle';
import { FakeCatalogueApi, fakeCatalogueApi, problem, provideCatalogueApiFake, substitution } from '../../data-access/testing/fake-catalogue-api';
import { Substitution } from '../../domain/substitutions';
import { SubstitutionsPage } from './substitutions.page';

class FakeAudio implements PreviewAudio {
  paused = true; currentTime = 0; duration = 30; onended = null;
  readonly play = vi.fn(() => { this.paused = false; return Promise.resolve(); });
  readonly pause = vi.fn(() => { this.paused = true; });
}

describe('SubstitutionsPage', () => {
  let api: FakeCatalogueApi;
  let router: { navigate: ReturnType<typeof vi.fn> };

  async function render(options: { items?: Substitution[]; query?: Record<string, string>; api?: Partial<FakeCatalogueApi> } = {}) {
    api = fakeCatalogueApi({ listSubstitutions: vi.fn(async () => options.items ?? []), ...options.api });
    router = { navigate: vi.fn(async () => true) };
    const params = convertToParamMap(options.query ?? {});
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(), provideCatalogueApiFake(api),
        { provide: Router, useValue: router },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: params }, queryParamMap: of(params) } },
        { provide: PREVIEW_AUDIO_FACTORY, useValue: () => new FakeAudio() },
      ],
    });
    const fixture = TestBed.createComponent(SubstitutionsPage);
    fixture.detectChanges();
    await fixture.whenStable();
    await flushMicrotasks();
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const settle = async () => { await fixture.whenStable(); await flushMicrotasks(); fixture.detectChanges(); };
    return { fixture, element, settle, player: fixture.debugElement.injector.get(AudioPreviewPlayer) };
  }

  const many = (count: number) => Array.from({ length: count }, (_, i) => substitution({ id: i + 1, originalTitle: `Titre ${i + 1}`, replacementTitle: `Titre ${i + 1}` }));

  it('dit que la liste est vide quand rien n\'est remplacé', async () => {
    const { element } = await render();

    expect(element.querySelector('[data-testid="substitutions-empty"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="substitutions-pager"]')).toBeNull();
  });

  it('montre le titre d\'origine, l\'écart de durée d\'une version proche et le remplaçant si son titre diffère', async () => {
    const { element } = await render({ items: [substitution()] });

    const row = element.querySelector('[data-testid="substitution-row"]')!;
    expect(row.textContent).toContain('One More Time');
    expect(row.querySelector('[data-testid="substitution-gap"]')).not.toBeNull();
    expect(row.querySelector('[data-testid="substitution-replacement"]')?.textContent).toContain('One More Time (Radio Edit)');
  });

  it('un même enregistrement n\'a ni écart ni titre de remplaçant quand les titres sont égaux', async () => {
    const { element } = await render({ items: [substitution({ kind: 'same_isrc', replacementTitle: 'One More Time', replacementDurationSeconds: 320 })] });

    expect(element.querySelector('[data-testid="substitution-gap"]')).toBeNull();
    expect(element.querySelector('[data-testid="substitution-replacement"]')).toBeNull();
  });

  it('pagine par dix, côté navigateur, et garde la page dans l\'adresse', async () => {
    const { element, settle } = await render({ items: many(14) });

    expect(element.querySelectorAll('[data-testid="substitution-row"]')).toHaveLength(10);
    (element.querySelector('[data-testid="substitutions-next"]') as HTMLButtonElement).click();
    await settle();

    expect(element.querySelectorAll('[data-testid="substitution-row"]')).toHaveLength(4);
    expect(router.navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { page: 2 } }));
    expect((element.querySelector('[data-testid="substitutions-next"]') as HTMLButtonElement).disabled).toBe(true);
  });

  it('ouvre la page de l\'adresse (?page=2)', async () => {
    const { element } = await render({ items: many(14), query: { page: '2' } });

    expect(element.querySelectorAll('[data-testid="substitution-row"]')).toHaveLength(4);
  });

  it('le ▶ demande un extrait frais du remplaçant à chaque écoute', async () => {
    const { element, settle } = await render({ items: [substitution()] });
    const play = () => (element.querySelector('[data-testid="substitution-listen"]') as HTMLButtonElement).click();

    play();
    await settle();
    play();
    await settle();
    play();
    await settle();

    expect(api.substitutionPreviewUrl).toHaveBeenCalledWith(12);
  });

  it('une panne d\'écoute ne fait rien jouer', async () => {
    const { element, settle, player } = await render({
      items: [substitution()], api: { substitutionPreviewUrl: vi.fn(async () => { throw problem(503, 'catalogue.deezer_unavailable'); }) },
    });

    (element.querySelector('[data-testid="substitution-listen"]') as HTMLButtonElement).click();
    await settle();

    expect(player.playingKey()).toBeNull();
  });

  it('ouvre le détail du remplacement de l\'adresse, avec les deux liens Deezer', async () => {
    const { element } = await render({ items: [substitution()], query: { remplacement: '1' } });

    const detail = element.querySelector('[data-testid="substitution-detail"]')!;
    expect(detail.textContent).toContain('Daft Punk');
    expect(detail.querySelector<HTMLAnchorElement>('[data-testid="substitution-original-link"]')?.href).toContain('/track/11');
    expect(detail.querySelector<HTMLAnchorElement>('[data-testid="substitution-replacement-link"]')?.href).toContain('/track/12');
  });

  it('une erreur de lecture se montre avec son code, sans liste', async () => {
    const { element } = await render({ api: { listSubstitutions: vi.fn(async () => { throw problem(500, 'common.unexpected'); }) } });

    expect(element.querySelector('app-admin-load-error')).not.toBeNull();
    expect(element.querySelector('[data-testid="substitutions-list"]')).toBeNull();
  });
});
