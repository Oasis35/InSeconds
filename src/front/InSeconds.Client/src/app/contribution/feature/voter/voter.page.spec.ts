import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { PREVIEW_AUDIO_FACTORY } from '../../../core/audio-preview/audio-preview.player';
import { settle } from '../../../core/testing/settle';
import { VoteCountService } from '../../data-access/vote-count.service';
import { FakeAudio } from '../../data-access/testing/fake-audio';
import { FakeContributionApi, VOTE_A, VOTE_B, VOTE_C, apiProblem, provideFakeContributionApi } from '../../data-access/testing/fake-contribution-api';
import { VoterPage } from './voter.page';

describe('VoterPage', () => {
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
    const fixture = TestBed.createComponent(VoterPage);
    fixture.detectChanges();
    await settle(fixture);
    const el = fixture.nativeElement as HTMLElement;
    const q = (testId: string) => el.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
    const click = async (testId: string) => { q(testId)!.click(); await settle(fixture); };
    return { fixture, el, q, click };
  }

  it('montre le premier morceau sans voix, sa question, ses trois réponses et sa place, sans pochette', async () => {
    const { el, q } = await render();

    expect(q('voter-title')!.textContent).toContain('One More Time');
    expect(el.textContent).toContain('Daft Punk · 2000');
    expect(el.textContent).toContain('contribution.vote.question');
    expect(['vote-yes', 'vote-no', 'vote-unknown'].every(id => q(id) !== null)).toBe(true);
    expect(el.querySelector('img')).toBeNull();
    expect(q('voter-position')!.textContent).toContain('contribution.vote.position');
  });

  it('un tap enregistre la voix et passe au morceau suivant, et le nombre à voter baisse', async () => {
    const { q, click } = await render();
    const count = TestBed.inject(VoteCountService);
    expect(count.toVote()).toBe(3);

    await click('vote-yes');

    expect(api.calls).toContain(`castVote:${VOTE_A.candidateId}:yes`);
    expect(q('voter-title')!.textContent).toContain('Sexy Boy');
    expect(count.toVote()).toBe(2);
    expect(q('voter-voted-21')).not.toBeNull();
  });

  it('chaque réponse part avec son nom : yes, no, unknown', async () => {
    const { click } = await render();

    await click('vote-no');
    await click('vote-unknown');

    expect(api.calls.filter(call => call.startsWith('castVote'))).toEqual([`castVote:${VOTE_A.candidateId}:no`, `castVote:${VOTE_B.candidateId}:unknown`]);
  });

  it('« Annuler » rouvre le morceau qu\'on vient de voter', async () => {
    const { q, click } = await render();
    await click('vote-yes');
    expect(q('voter-undo')).not.toBeNull();

    await click('voter-undo');

    expect(q('voter-title')!.textContent).toContain('One More Time');
    expect(q('voter-undo')).toBeNull();
  });

  it('toucher sa réponse rouvre un morceau déjà voté et la nouvelle voix remplace l\'ancienne', async () => {
    api.votes = [{ ...VOTE_A, myChoice: 'yes' }, VOTE_B];
    const { q, click } = await render();
    expect(q('voter-title')!.textContent).toContain('Sexy Boy');

    await click('voter-change');
    expect(q('voter-title')!.textContent).toContain('One More Time');
    expect(q('voter-current-choice')!.textContent).toContain('contribution.vote.yourVote');

    await click('vote-no');
    expect(api.calls).toContain(`castVote:${VOTE_A.candidateId}:no`);
    expect(q('voter-title')!.textContent).toContain('Sexy Boy');
  });

  it('les trois réponses ont le même poids : même style, dans l\'ordre oui, non, jamais entendu, sans « ? » d\'aide', async () => {
    const { el, q } = await render();

    const buttons = [...q('voter-choices')!.querySelectorAll('button')];
    expect(buttons.map(button => button.dataset['testid'])).toEqual(['vote-yes', 'vote-no', 'vote-unknown']);
    expect(buttons.map(button => button.textContent!.trim())).toEqual(['yes', 'no', 'unknown'].map(choice => `contribution.vote.choice.${choice}`));
    expect(new Set(buttons.map(button => button.className)).size).toBe(1);
    expect(buttons[0].classList).toContain('app-button--accent');
    expect(q('help-toggle')).toBeNull();
    expect(el.querySelector('.app-button--primary')).toBeNull();
  });

  it('quand tout est voté : « Tu as tout voté, merci »', async () => {
    api.votes = [{ ...VOTE_A, myChoice: 'no' }, { ...VOTE_C, myChoice: 'unknown' }];
    const { q } = await render();

    expect(q('voter-done')).not.toBeNull();
    expect(q('voter-card')).toBeNull();
    expect(q('voter-voted-21')).not.toBeNull();
  });

  it('une liste vide le dit simplement', async () => {
    api.votes = [];
    const { q } = await render();

    expect(q('voter-empty')).not.toBeNull();
    expect(q('voter-card')).toBeNull();
  });

  it('une panne de lecture se dit, avec « Réessayer »', async () => {
    api.listError = apiProblem(500, 'common.internal_error');
    const { q, click } = await render();
    expect(q('voter-error')).not.toBeNull();

    api.listError = null;
    await click('voter-retry');
    expect(q('voter-card')).not.toBeNull();
  });

  it('un échec d\'enregistrement se dit et garde la carte, sans rien changer', async () => {
    api.castError = apiProblem(500, 'common.internal_error');
    const { q, click } = await render();

    await click('vote-yes');

    expect(q('voter-vote-error')).not.toBeNull();
    expect(q('voter-title')!.textContent).toContain('One More Time');
    expect(TestBed.inject(VoteCountService).toVote()).toBe(3);
  });

  it('un morceau qui n\'est plus au vote (404) sort de la liste : l\'écran dit son titre, sans erreur', async () => {
    api.castError = apiProblem(404, 'catalogue.candidate_not_found');
    const { q, click } = await render();

    await click('vote-yes');

    expect(q('voter-vote-error')).toBeNull();
    expect(q('voter-gone')!.textContent).toContain('contribution.vote.gone');
    expect(q('voter-title')!.textContent).toContain('Sexy Boy');
    expect(TestBed.inject(VoteCountService).toVote()).toBe(2);
  });

  it('le ▶ demande une adresse fraîche à chaque écoute (piège 14) et joue cet extrait', async () => {
    const { q, click } = await render();

    await click('voter-play');

    expect(api.calls).toContain(`votePreview:${VOTE_A.candidateId}`);
    expect(played.at(-1)!.url).toBe('https://cdn.example/vote-21.mp3');
  });

  it('un extrait introuvable (404) retire le morceau et le dit, jusqu\'à la prochaine action', async () => {
    api.previewError = apiProblem(404, 'catalogue.candidate_not_found');
    const { q, click } = await render();

    await click('voter-play');

    expect(q('voter-title')!.textContent).toContain('Sexy Boy');
    expect(q('voter-gone')).not.toBeNull();

    api.previewError = null;
    await click('voter-play');
    expect(q('voter-gone')).toBeNull();
  });
  it('pendant l\'envoi d\'une voix, ni ▶ ni « Tes votes » ne répondent et « Annuler » disparaît : la carte va changer', async () => {
    const { fixture, q, click } = await render();
    await click('vote-yes');
    let send!: () => void;
    api.castVote = () => new Promise<void>(resolve => { send = resolve; });

    await click('vote-no');
    expect(q('voter-undo')).toBeNull();
    for (const id of ['voter-play', 'voter-change']) expect((q(id) as HTMLButtonElement).disabled).toBe(true);
    await click('voter-play');
    expect(api.calls.filter(call => call.startsWith('votePreview'))).toEqual([]);

    send();
    await settle(fixture);
    await click('voter-play');
    expect(q('voter-title')!.textContent).toContain('Lisztomania');
    expect(api.calls).toContain(`votePreview:${VOTE_C.candidateId}`);
  });
  it('« Annuler » coupe l\'extrait de la carte suivante', async () => {
    const { click } = await render();
    await click('vote-yes');
    await click('voter-play');
    const audio = played.at(-1)!;
    const pause = vi.spyOn(audio, 'pause');

    await click('voter-undo');

    expect(pause).toHaveBeenCalled();
  });

  it('un 404 à l\'écoute d\'un morceau rouvert revient au morceau sans voix, pas à « tout voté »', async () => {
    api.votes = [{ ...VOTE_A, myChoice: 'yes' }, VOTE_B];
    const { q, click } = await render();
    await click('voter-change');
    api.previewError = apiProblem(404, 'catalogue.candidate_not_found');

    await click('voter-play');

    expect(q('voter-done')).toBeNull();
    expect(q('voter-title')!.textContent).toContain('Sexy Boy');
  });

  it('le dernier morceau disparu se dit aussi, au-dessus de la liste vide', async () => {
    api.votes = [VOTE_A];
    api.previewError = apiProblem(404, 'catalogue.candidate_not_found');
    const { q, click } = await render();

    await click('voter-play');

    expect(q('voter-gone')).not.toBeNull();
    expect(q('voter-empty')).not.toBeNull();
  });

  describe('la carte part du côté de la réponse', () => {
    const ghosts = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('main > [aria-hidden="true"][inert]')];

    it('la voix reçue : une copie du morceau voté s\'en va, le suivant est déjà là et se vote tout de suite', async () => {
      const { el, q, click } = await render();
      await click('vote-yes');

      expect(ghosts(el)).toHaveLength(1);
      expect(ghosts(el)[0].textContent).toContain('One More Time');
      expect(ghosts(el)[0].querySelector('[data-testid]')).toBeNull();
      expect(q('voter-title')!.textContent).toContain('Sexy Boy');
      expect((q('vote-no') as HTMLButtonElement).disabled).toBe(false);
      await vi.waitFor(() => expect(ghosts(el)).toHaveLength(0));
    });

    it('la voix refusée : la carte ne bouge pas', async () => {
      const { el, q, click } = await render();
      api.castVote = () => Promise.reject(apiProblem(500, 'server.error'));
      await click('vote-yes');

      expect(ghosts(el)).toHaveLength(0);
      expect(q('voter-title')!.textContent).toContain('One More Time');
      expect(q('voter-vote-error')).not.toBeNull();
    });

    it('en mouvement réduit : pas de copie', async () => {
      const flag = globalThis.window as { __disableAnimations?: boolean };
      flag.__disableAnimations = true;
      try {
        const { el, q, click } = await render();
        await click('vote-unknown');
        expect(ghosts(el)).toHaveLength(0);
        expect(q('voter-title')!.textContent).toContain('Sexy Boy');
      } finally {
        delete flag.__disableAnimations;
      }
    });
  });
});
