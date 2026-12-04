import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { PREVIEW_AUDIO_FACTORY } from '../../../core/audio-preview/audio-preview.player';
import { flushMicrotasks, settle } from '../../../core/testing/settle';
import { SEARCH_DEBOUNCE_MS } from '../../data-access/proposer.store';
import { FakeAudio } from '../../data-access/testing/fake-audio';
import { FakeContributionApi, apiProblem, LOLITA, MARRE, provideFakeContributionApi } from '../../data-access/testing/fake-contribution-api';
import { ProposerPage } from './proposer.page';

describe('ProposerPage', () => {
  let api: FakeContributionApi;
  let played: FakeAudio[];

  beforeEach(() => {
    api = new FakeContributionApi();
    played = [];
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]), provideTranslateService(), provideFakeContributionApi(api),
        { provide: PREVIEW_AUDIO_FACTORY, useValue: (url: string) => { const audio = new FakeAudio(url); played.push(audio); return audio; } },
      ],
    });
  });

  async function render() {
    const fixture = TestBed.createComponent(ProposerPage);
    fixture.detectChanges();
    await settle(fixture);
    const el = fixture.nativeElement as HTMLElement;
    const type = async (text: string) => {
      const input = el.querySelector<HTMLInputElement>('[data-testid="proposer-query"]')!;
      input.value = text;
      input.dispatchEvent(new Event('input'));
      await new Promise(resolve => setTimeout(resolve, SEARCH_DEBOUNCE_MS + 20));
      await settle(fixture);
    };
    const rows = () => [...el.querySelectorAll<HTMLElement>('[data-testid^="proposer-row-"]:not([data-testid="proposer-row-error"])')];
    return { fixture, el, type, rows };
  }

  it("propositions fermées : un message à la place du champ de recherche, sans appeler Deezer", async () => {
    api.proposalsOpenValue = false;
    const { el } = await render();

    expect(el.querySelector('[data-testid="proposer-closed"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="proposer-query"]')).toBeNull();
    expect(el.querySelector('[data-testid="proposer-note"]')).toBeNull();
    expect(api.calls).toEqual(['proposalsOpen']);
  });

  it("statut illisible : l'écran reste utilisable", async () => {
    api.statusError = apiProblem(500, 'server.error');
    const { el } = await render();

    expect(el.querySelector('[data-testid="proposer-query"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="proposer-closed"]')).toBeNull();
  });

  it('affiche les résultats sans pochette, avec artiste et année', async () => {
    const { el, type, rows } = await render();

    await type('alizée');

    expect(rows()).toHaveLength(2);
    expect(rows()[0].textContent).toContain('Moi... Lolita');
    expect(rows()[0].textContent).toContain('Alizée · 2000');
    expect(el.querySelector('img')).toBeNull();
  });

  it('« Proposer » devient « Reçu » sans rien dire du pool', async () => {
    const { el, fixture, type, rows } = await render();
    await type('alizée');

    rows()[1].querySelector<HTMLButtonElement>('[data-testid="proposer-submit"]')!.click();
    await settle(fixture);

    expect(api.calls).toContain(`propose:${MARRE.deezerTrackId}`);
    expect(rows()[1].querySelector('[data-testid="proposer-received"]')).not.toBeNull();
    expect(rows()[1].querySelector('[data-testid="proposer-submit"]')).toBeNull();
    expect(rows()[0].querySelector('[data-testid="proposer-submit"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="proposer-row-error"]')).toBeNull();
  });

  it('un refus de la proposition se dit sur sa ligne, qui reste proposable', async () => {
    const { fixture, type, rows } = await render();
    api.proposeError = apiProblem(429, 'common.too_many_requests');
    await type('alizée');

    rows()[0].querySelector<HTMLButtonElement>('[data-testid="proposer-submit"]')!.click();
    await settle(fixture);

    expect(rows()[0].textContent).toContain('errors.common.too_many_requests');
    expect(rows()[0].querySelector('[data-testid="proposer-submit"]')).not.toBeNull();
  });

  it('une panne de Deezer se dit avec « Réessayer »', async () => {
    const { el, fixture, type } = await render();
    api.searchError = apiProblem(503, 'catalogue.deezer_unavailable');
    await type('alizée');

    expect(el.querySelector('[data-testid="proposer-error"]')!.textContent).toContain('errors.catalogue.deezer_unavailable');

    api.searchError = null;
    el.querySelector<HTMLButtonElement>('[data-testid="proposer-retry"]')!.click();
    await settle(fixture);

    expect(el.querySelector('[data-testid="proposer-error"]')).toBeNull();
    expect(el.querySelector('[data-testid="proposer-results"]')).not.toBeNull();
  });

  it('une recherche sans résultat le dit ; un champ vide ne dit rien', async () => {
    const { el, type } = await render();
    expect(el.querySelector('[data-testid="proposer-empty"]')).toBeNull();

    api.results = [];
    await type('zzzzzz');

    expect(el.querySelector('[data-testid="proposer-empty"]')).not.toBeNull();
  });

  it("▶ joue l'extrait de la ligne, un seul son à la fois", async () => {
    const { fixture, type, rows } = await render();
    await type('alizée');

    rows()[0].querySelector<HTMLButtonElement>('[data-testid="proposer-play"]')!.click();
    await settle(fixture);
    await flushMicrotasks();
    rows()[1].querySelector<HTMLButtonElement>('[data-testid="proposer-play"]')!.click();
    await settle(fixture);
    await flushMicrotasks();

    expect(played.map(audio => audio.url)).toEqual([LOLITA.previewUrl, MARRE.previewUrl]);
    expect(played[0].pause).toHaveBeenCalled();
  });
});
