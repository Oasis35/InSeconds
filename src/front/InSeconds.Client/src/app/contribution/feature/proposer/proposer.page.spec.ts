import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { PREVIEW_AUDIO_FACTORY } from '../../../core/audio-preview/audio-preview.player';
import { flushMicrotasks, settle } from '../../../core/testing/settle';
import { ModalService } from '../../../ui/modal/modal.service';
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
    expect(api.calls.filter(call => call !== 'countVotes')).toEqual(['proposalsOpen', 'listProposals']);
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

  it('pendant une recherche, « Tes envois » laisse la place aux résultats', async () => {
    api.proposals = [{ deezerTrackId: 31, artist: 'Alizée', title: 'Moi... Lolita', proposedAt: new Date() }];
    const { el, type } = await render();
    expect(el.querySelector('[data-testid="proposals"]')).not.toBeNull();

    await type('alizée');
    expect(el.querySelector('[data-testid="proposals"]')).toBeNull();

    await type('');
    expect(el.querySelector('[data-testid="proposals"]')).not.toBeNull();
  });

  it('« + » devient une coche sans rien dire du pool', async () => {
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

  describe('Tes envois', () => {
    const daysAgo = (n: number) => new Date(Date.now() - n * 24 * 60 * 60 * 1000);
    beforeEach(() => {
      api.proposals = [
        { deezerTrackId: 31, artist: 'Alizée', title: 'Moi... Lolita', proposedAt: daysAgo(1) },
        { deezerTrackId: 32, artist: 'Air', title: 'Sexy Boy', proposedAt: daysAgo(20) },
      ];
    });

    it('le tableau compte les envois et ne montre aucun statut', async () => {
      const { el } = await render();

      expect(el.querySelector('[data-testid="proposals-title"]')?.textContent).toContain('2');
      expect(el.querySelectorAll('[data-testid^="proposal-3"]')).toHaveLength(2);
      expect(el.querySelector('[data-testid="proposals-filters"]')).toBeNull();
    });

    it("un tableau vide n'affiche rien", async () => {
      api.proposals = [];
      const { el } = await render();

      expect(el.querySelector('[data-testid="proposals"]')).toBeNull();
    });

    it('propositions fermées : le tableau reste lisible', async () => {
      api.proposalsOpenValue = false;
      const { el } = await render();

      expect(el.querySelector('[data-testid="proposer-closed"]')).not.toBeNull();
      expect(el.querySelector('[data-testid="proposals"]')).not.toBeNull();
    });

    it('les filtres sont repliés, puis filtrent par texte et par période', async () => {
      const { fixture, el } = await render();

      el.querySelector<HTMLElement>('[data-testid="proposals-filters-toggle"]')!.click();
      await settle(fixture);
      const input = el.querySelector<HTMLInputElement>('[data-testid="proposals-filter-text"]')!;
      input.value = 'air';
      input.dispatchEvent(new Event('input'));
      await settle(fixture);
      expect(el.querySelectorAll('[data-testid^="proposal-3"]')).toHaveLength(1);

      input.value = '';
      input.dispatchEvent(new Event('input'));
      el.querySelector<HTMLElement>('[data-testid="proposals-period-7d"]')!.click();
      await settle(fixture);
      expect(el.querySelectorAll('[data-testid^="proposal-3"]')).toHaveLength(1);
      expect(el.querySelector('[data-testid="proposal-31"]')).not.toBeNull();
    });

    it("la croix demande confirmation : « Garder » ne retire rien, « Annuler l'envoi » retire la ligne", async () => {
      const { fixture, el } = await render();
      const modal = TestBed.inject(ModalService);
      const confirm = vi.spyOn(modal, 'confirm').mockResolvedValueOnce(false).mockResolvedValueOnce(true);

      el.querySelector<HTMLElement>('[data-testid="proposal-31"] [data-testid="proposal-cancel"]')!.click();
      await settle(fixture);
      expect(api.calls).not.toContain('withdraw:31');
      expect(el.querySelector('[data-testid="proposal-31"]')).not.toBeNull();

      el.querySelector<HTMLElement>('[data-testid="proposal-31"] [data-testid="proposal-cancel"]')!.click();
      await settle(fixture);
      expect(confirm).toHaveBeenCalledTimes(2);
      expect(api.calls).toContain('withdraw:31');
      expect(el.querySelector('[data-testid="proposal-31"]')).toBeNull();
    });

    it('le ▶ réécoute un envoi par une adresse fraîche', async () => {
      const { fixture, el } = await render();

      el.querySelector<HTMLElement>('[data-testid="proposal-31"] [data-testid="proposal-play"]')!.click();
      await settle(fixture);

      expect(api.calls).toContain('proposalPreview:31');
      expect(played.map(audio => audio.url)).toContain('https://cdn.example/sent-31.mp3');
    });

    it('un morceau déjà envoyé porte la coche dans la recherche, sans « + »', async () => {
      api.results = [{ ...LOLITA, alreadyProposed: true }, MARRE];
      const { type, rows } = await render();

      await type('alizee');

      expect(rows()[0].querySelector('[data-testid="proposer-received"]')).not.toBeNull();
      expect(rows()[0].querySelector('[data-testid="proposer-submit"]')).toBeNull();
      expect(rows()[1].querySelector('[data-testid="proposer-submit"]')).not.toBeNull();
    });

    it('un morceau déjà au catalogue le dit sous son titre, comme dans l\'admin ; au sas, aucun message', async () => {
      api.results = [{ ...LOLITA, inCatalogue: true }, { ...MARRE, inSas: true }];
      const { type, rows } = await render();

      await type('alizee');

      expect(rows()[0].querySelector('[data-testid="proposer-in-catalogue"]')).not.toBeNull();
      expect(rows()[0].querySelector<HTMLButtonElement>('[data-testid="proposer-submit"]')!.disabled).toBe(true);
      expect(rows()[1].querySelector('[data-testid="proposer-in-catalogue"]')).toBeNull();
      expect(rows()[1].querySelector<HTMLButtonElement>('[data-testid="proposer-submit"]')!.disabled).toBe(false);
    });
  });
});
