import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { AnswerSearchPort } from '../../data-access/answer-search.port';
import { SEARCH_DEBOUNCE_MS } from '../../data-access/answer-search.store';
import { FakeAudioPort, provideFakeAudio } from '../../data-access/testing/fake-audio.port';
import { FakeWaveformPort, provideFakeWaveform } from '../../data-access/testing/fake-waveform.port';
import { TrackRoundStore } from '../../data-access/track-round.store';
import { AnswerSuggestion } from '../../domain/answer';
import { RoundResult } from '../../domain/round-result';
import { RoundConfig, RoundSubmission } from '../../domain/track-round';
import { TrackRoundComponent } from './track-round.component';

const CONFIG: RoundConfig = {
  trackId: 7,
  previewUrl: 'https://cdn.example/extrait.mp3',
  listen: { steps: [0.5, 1, 2, 5, 10], extendable: true },
};

const RESULT: RoundResult = {
  artistCorrect: true, titleCorrect: true, correctArtist: 'Daft Punk', correctTitle: 'Get Lucky', coverUrl: null,
  listenedSeconds: 0.5, distribution: [{ durationSeconds: 0.5, count: 4 }], notFoundCount: 1,
};

const DAFT: AnswerSuggestion = { artist: 'Daft Punk', title: 'Get Lucky' };
const MUSE: AnswerSuggestion = { artist: 'Muse', title: 'Uprising' };

@Component({
  imports: [TrackRoundComponent],
  template: `
    <app-track-round [result]="result()" [layout]="layout()" [skipLabelKey]="skipLabelKey()" [alert]="alert()" [timeUp]="timeUp()"
      [choices]="choices()" [locked]="locked()" (answered)="answered.push($event)">
      <span roundCorner>0:45</span>
      <p roundAids>Cartes du mode</p>
      <p roundReveal>Révélation du mode</p>
      <button roundActions type="button">Bonus</button>
      <span roundScore>+850 pts</span>
      <button roundNext type="button">Piste suivante</button>
    </app-track-round>`,
})
class Host {
  readonly result = signal<RoundResult | null>(null);
  readonly layout = signal<'stacked' | 'inline'>('stacked');
  readonly skipLabelKey = signal('gameplay.round.skip');
  readonly alert = signal(false);
  readonly timeUp = signal(false);
  readonly choices = signal<readonly { artist: string; title: string }[] | null>(null);
  readonly locked = signal(false);
  readonly answered: RoundSubmission[] = [];
}

describe('TrackRoundComponent', () => {
  let audio: FakeAudioPort;
  let store: InstanceType<typeof TrackRoundStore>;
  let fixture: ComponentFixture<Host>;
  let element: HTMLElement;
  let search: ReturnType<typeof vi.fn<(query: string) => Promise<AnswerSuggestion[]>>>;

  beforeEach(() => {
    vi.useFakeTimers();
    audio = new FakeAudioPort();
    search = vi.fn(() => Promise.resolve([DAFT, MUSE]));
    TestBed.configureTestingModule({
      providers: [provideTranslateService(), provideFakeAudio(audio), provideFakeWaveform(new FakeWaveformPort()), TrackRoundStore, { provide: AnswerSearchPort, useValue: { search } }],
    });
    store = TestBed.inject(TrackRoundStore);
    fixture = TestBed.createComponent(Host);
    element = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  afterEach(() => vi.useRealTimers());

  const refresh = () => {
    TestBed.tick();
    fixture.detectChanges();
  };
  const emit = (state: Parameters<FakeAudioPort['emit']>[0], position?: number) => {
    audio.emit(state, position);
    refresh();
  };
  const start = (config: Partial<RoundConfig> = {}) => {
    store.start({ ...CONFIG, ...config });
    refresh();
  };
  const input = () => element.querySelector<HTMLInputElement>('input')!;
  const button = (text: string) => Array.from(element.querySelectorAll('button')).find(b => b.textContent?.includes(text) || b.title.includes(text));
  const type = (value: string) => {
    input().value = value;
    input().dispatchEvent(new Event('input'));
    refresh();
  };
  const submitForm = () => {
    element.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    refresh();
  };
  const press = (key: string) => {
    const event = new KeyboardEvent('keydown', { key, cancelable: true, bubbles: true });
    input().dispatchEvent(event);
    refresh();
    return event;
  };
  async function showSuggestions(query = 'daft') {
    type(query);
    await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS);
    refresh();
  }

  it('n\'affiche rien tant qu\'aucune manche n\'a démarré', () => {
    expect(element.querySelector('app-round-player')).toBeNull();
    expect(element.querySelector('form')).toBeNull();
  });

  describe('emplacements et réponses proposées du mode', () => {
    it('les cartes du mode au-dessus de la saisie', () => {
      start();

      const cards = element.querySelector('[roundAids]')!;
      expect(cards.textContent).toBe('Cartes du mode');
      expect(cards.compareDocumentPosition(input()) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    });

    it('avec des réponses proposées : plus de champ ni de « Valider », toucher une réponse l\'envoie', () => {
      fixture.componentInstance.choices.set([{ artist: 'Muse', title: 'Uprising' }, DAFT]);
      start();
      emit('ready');

      expect(element.querySelector('input')).toBeNull();
      expect(button('gameplay.answer.validate')).toBeUndefined();
      const options = element.querySelectorAll<HTMLButtonElement>('[data-testid="round-choice"]');
      expect(options).toHaveLength(2);
      // L'artiste et le titre séparés comme dans la saisie, espace compris avant le tiret.
      expect(options[0].textContent?.replace(/\s+/g, ' ').trim()).toBe('Muse - Uprising');
      options[1].click();
      refresh();

      expect(fixture.componentInstance.answered.map(a => [a.artist, a.title])).toEqual([['Daft Punk', 'Get Lucky']]);
    });

    it('des réponses proposées après une saisie : le texte tapé disparaît, le temps écoulé n\'envoie rien de caché', () => {
      start();
      emit('ready');
      input().value = 'Daft';
      input().dispatchEvent(new Event('input'));
      refresh();

      fixture.componentInstance.choices.set([{ artist: 'Muse', title: 'Uprising' }, DAFT]);
      refresh();
      fixture.componentInstance.timeUp.set(true);
      refresh();

      expect(fixture.componentInstance.answered.map(a => [a.artist, a.title])).toEqual([[null, null]]);
    });

    it('verrouillée par le mode : ni « Valider » ni réponse proposée ne partent, le temps écoulé attend le verrou', () => {
      fixture.componentInstance.locked.set(true);
      fixture.componentInstance.choices.set([DAFT]);
      start();
      emit('ready');

      element.querySelector<HTMLButtonElement>('[data-testid="round-choice"]')!.click();
      fixture.componentInstance.timeUp.set(true);
      refresh();
      expect(fixture.componentInstance.answered).toEqual([]);

      fixture.componentInstance.locked.set(false);
      refresh();
      expect(fixture.componentInstance.answered).toHaveLength(1);
    });

    it('le mode peut remplacer le libellé de « Passer » (Run : une vie) ; le Daily garde le sien', () => {
      start();
      expect(element.querySelector('[data-testid="round-skip"]')?.textContent?.trim()).toBe('gameplay.round.skip');

      fixture.componentInstance.skipLabelKey.set('custom.skip.label');
      refresh();
      expect(element.querySelector('[data-testid="round-skip"]')?.textContent?.trim()).toBe('custom.skip.label');
    });

    it.each(['stacked', 'inline'] as const)('« Passer » est le même lien discret sous « Valider » (disposition %s)', (layout) => {
      fixture.componentInstance.layout.set(layout);
      start();

      expect(element.querySelector('[data-testid="round-skip"]')?.className).toContain('underline');
    });
  });

  describe('écoute et saisie', () => {
    it('le lecteur et la saisie sont là dès le chargement du son', () => {
      start();
      expect(element.querySelector('app-round-player')).not.toBeNull();
      expect(input()).not.toBeNull();
      expect(element.querySelector('[data-testid="round-timer"]')?.textContent?.trim()).toBe('…');
    });

    it('« ↺ » et « ▶ » pilotent le lecteur', () => {
      start();
      emit('playing', 0.2);
      button('▶ 1\u00a0s')!.click();
      refresh();
      expect(audio.calls.at(-1)).toBe('playUntil 1');

      emit('finished', 1);
      button('gameplay.round.replay')!.click();
      expect(audio.calls.at(-1)).toBe('replay 1');
    });

    it('un échec de lecture masque la saisie ; « Réessayer » repart (piège 33)', () => {
      start();
      emit('error');
      expect(element.querySelector('form')).toBeNull();
      expect(element.querySelector('[role="alert"]')?.textContent).toContain('gameplay.round.playbackError');

      button('gameplay.round.retry')!.click();
      refresh();

      expect(audio.calls.filter(call => call.startsWith('load'))).toHaveLength(2);
      expect(element.querySelector('form')).not.toBeNull();
    });

    it('« Passer » après un échec envoie une réponse vide sans confirmation', () => {
      start();
      emit('error');
      button('gameplay.round.skip')!.click();
      expect(fixture.componentInstance.answered).toEqual([
        { trackId: 7, listenedSeconds: 0.5, wasExtended: false, artist: null, title: null },
      ]);
    });

    it('un morceau sans extrait : message et « Passer » directement', () => {
      start({ previewUrl: null });
      expect(element.textContent).toContain('gameplay.round.noPreview');
      expect(element.querySelector('form')).toBeNull();
      button('gameplay.round.skip')!.click();
      expect(fixture.componentInstance.answered).toHaveLength(1);
    });
  });

  describe('réponse', () => {
    beforeEach(() => {
      start();
      emit('finished', 0.5);
    });

    it('valider envoie le palier, la prolongation et la saisie libre coupée au premier « - »', () => {
      type('Daft Punk - Get Lucky');
      submitForm();

      expect(fixture.componentInstance.answered).toEqual([
        { trackId: 7, listenedSeconds: 0.5, wasExtended: false, artist: 'Daft Punk', title: 'Get Lucky' },
      ]);
      expect(button('…')?.disabled).toBe(true);
    });

    it('une proposition choisie donne la réponse exacte', async () => {
      await showSuggestions('daf');
      element.querySelectorAll('li')[1].dispatchEvent(new MouseEvent('mousedown', { cancelable: true, bubbles: true }));
      refresh();
      expect(input().value).toBe('Muse - Uprising');
      submitForm();

      expect(fixture.componentInstance.answered[0]).toMatchObject({ artist: 'Muse', title: 'Uprising' });
    });

    it('↓ ↓ Entrée choisit une proposition au lieu de valider ; Entrée ensuite valide', async () => {
      await showSuggestions('daf');
      press('ArrowDown');
      press('ArrowDown');
      expect(element.querySelectorAll('li')[1].getAttribute('aria-selected')).toBe('true');

      expect(press('Enter').defaultPrevented).toBe(true);
      expect(input().value).toBe('Muse - Uprising');
      expect(element.querySelector('ul')).toBeNull();
      expect(fixture.componentInstance.answered).toEqual([]);

      submitForm();
      expect(fixture.componentInstance.answered).toHaveLength(1);
    });

    it('↓ Entrée enchaînés sans rafraîchir entre les deux choisissent la première proposition (frappes rapides)', async () => {
      await showSuggestions('daf');
      const down = new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true, bubbles: true });
      const enter = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true, bubbles: true });
      input().dispatchEvent(down);
      input().dispatchEvent(enter);
      refresh();

      expect(enter.defaultPrevented).toBe(true);
      expect(input().value).toBe('Daft Punk - Get Lucky');
      expect(fixture.componentInstance.answered).toEqual([]);
    });

    it('↑ sans surbrillance puis Entrée choisit la dernière proposition', async () => {
      await showSuggestions('daf');
      press('ArrowUp');

      expect(press('Enter').defaultPrevented).toBe(true);
      expect(input().value).toBe('Muse - Uprising');
    });

    it('Échap ferme la liste sans toucher au champ', async () => {
      await showSuggestions('daf');
      press('Escape');
      expect(element.querySelector('ul')).toBeNull();
      expect(input().value).toBe('daf');
    });

    it('✕ vide le champ et la liste', async () => {
      await showSuggestions('daf');
      element.querySelector('button[title="gameplay.answer.clear"]')!.dispatchEvent(new MouseEvent('mousedown', { cancelable: true, bubbles: true }));
      refresh();
      expect(input().value).toBe('');
      expect(element.querySelector('ul')).toBeNull();
    });

    it('valider un champ vide demande confirmation ; retaper la ferme', () => {
      submitForm();
      expect(element.textContent).toContain('gameplay.answer.emptyConfirm');
      expect(fixture.componentInstance.answered).toEqual([]);

      type('d');
      expect(element.textContent).not.toContain('gameplay.answer.emptyConfirm');
    });

    it('confirmer une réponse vide l\'envoie', () => {
      submitForm();
      button('gameplay.answer.submitAnyway')!.click();
      expect(fixture.componentInstance.answered).toEqual([
        { trackId: 7, listenedSeconds: 0.5, wasExtended: false, artist: null, title: null },
      ]);
    });

    it('« Passer » : confirmation, annulation, puis envoi d\'une réponse vide malgré la saisie', () => {
      type('Daft Punk - Get Lucky');
      button('gameplay.round.skip')!.click();
      refresh();
      expect(element.textContent).toContain('gameplay.answer.skipConfirm');

      button('gameplay.answer.cancel')!.click();
      refresh();
      expect(element.textContent).not.toContain('gameplay.answer.skipConfirm');

      button('gameplay.round.skip')!.click();
      refresh();
      button('gameplay.answer.skipAnyway')!.click();
      expect(fixture.componentInstance.answered).toEqual([
        { trackId: 7, listenedSeconds: 0.5, wasExtended: false, artist: null, title: null },
      ]);
    });

    it('un échec d\'envoi garde la saisie ; « Réessayer » renvoie la même réponse', () => {
      type('Daft Punk - Get Lucky');
      submitForm();
      store.submissionFailed();
      refresh();

      expect(element.querySelector('[role="alert"]')?.textContent).toContain('gameplay.answer.submitFailed');
      expect(input().value).toBe('Daft Punk - Get Lucky');

      button('gameplay.answer.retry')!.click();
      expect(fixture.componentInstance.answered).toHaveLength(2);
      expect(fixture.componentInstance.answered[1]).toEqual(fixture.componentInstance.answered[0]);
    });

    it('une seconde tentative offerte garde la saisie, renomme le bouton et dit ce qui est juste (piège 51)', () => {
      type('Daft Punk - Get Lucky');
      submitForm();
      expect(element.querySelector('[data-testid="round-retry-verdict"]')).toBeNull();

      store.retryOffered({ artistFound: true, titleFound: false });
      refresh();

      expect(element.querySelector('[data-testid="retry-verdict-artist"]')?.textContent).toContain('✓');
      expect(element.querySelector('[data-testid="retry-verdict-title"]')?.textContent).toContain('✕');
      expect(input().value).toBe('Daft Punk - Get Lucky');
      expect(button('gameplay.answer.validateRetry')).toBeDefined();
      // La seconde réponse est définitive : elle repart comme une autre.
      submitForm();
      expect(fixture.componentInstance.answered).toHaveLength(2);
    });

    it('une moitié trouvée : « Garder » prend la place de « Passer » et envoie la réponse sans saisie', () => {
      start({ listen: { ...CONFIG.listen, stake: () => 850 } });
      type('Daft Punk - Zzz');
      submitForm();
      store.retryOffered({ artistFound: true, titleFound: false });
      refresh();

      expect(element.querySelector('[data-testid="round-skip"]')).toBeNull();
      // Lecture impossible : « Garder » reste, à la place de « Passer » du lecteur.
      emit('error');
      expect(button('gameplay.round.skip')).toBeUndefined();
      element.querySelector<HTMLButtonElement>('[data-testid="round-keep"]')!.click();
      expect(fixture.componentInstance.answered.at(-1)).toMatchObject({ artist: null, title: null, keepFound: true });
    });

    it('deux moitiés fausses : deux croix', () => {
      type('Zzz - Yyy');
      submitForm();
      store.retryOffered({ artistFound: false, titleFound: false });
      refresh();

      expect(element.querySelector('[data-testid="retry-verdict-artist"]')?.textContent).toContain('✕');
      expect(element.querySelector('[data-testid="retry-verdict-title"]')?.textContent).toContain('✕');
    });

    it('un autre morceau efface les pastilles de la seconde tentative', () => {
      type('Daft Punk - Get Lucky');
      submitForm();
      store.retryOffered({ artistFound: true, titleFound: false });
      refresh();
      expect(element.querySelector('[data-testid="round-retry-verdict"]')).not.toBeNull();

      store.start({ ...CONFIG, trackId: 8 });
      refresh();

      expect(element.querySelector('[data-testid="round-retry-verdict"]')).toBeNull();
    });

    it('fait place aux boutons du mode', () => {
      expect(button('Bonus')).toBeDefined();
    });
  });

  describe('révélation', () => {
    beforeEach(() => {
      start();
      emit('finished', 0.5);
      type('Daft Punk - Get Lucky');
      submitForm();
    });

    it('sur écran tactile, le focus ne bouge pas à la révélation', () => {
      const pointer = (fine: boolean) =>
        vi.spyOn(window, 'matchMedia').mockImplementation(query => ({ matches: fine && query === '(pointer: fine)' }) as MediaQueryList);
      document.body.append(element);
      try {
        pointer(false);
        store.reveal();
        fixture.componentInstance.result.set(RESULT);
        refresh();
        expect(document.activeElement).not.toBe(button('Piste suivante'));
      } finally {
        vi.restoreAllMocks();
        element.remove();
      }
    });

    it('au PC, le focus passe au bouton de suite à la révélation', () => {
      vi.spyOn(window, 'matchMedia').mockImplementation(query => ({ matches: query === '(pointer: fine)' }) as MediaQueryList);
      document.body.append(element);
      try {
        store.reveal();
        fixture.componentInstance.result.set(RESULT);
        refresh();
        expect(document.activeElement).toBe(button('Piste suivante'));
      } finally {
        vi.restoreAllMocks();
        element.remove();
      }
    });

    it('remplace le lecteur et la saisie par la carte, avec les éléments du mode', () => {
      store.reveal();
      fixture.componentInstance.result.set(RESULT);
      refresh();

      expect(element.querySelector('app-round-player')).toBeNull();
      expect(element.querySelector('form')).toBeNull();
      expect(element.querySelector('[data-testid="reveal-answer"]')?.getAttribute('title')).toBe('Daft Punk - Get Lucky');
      expect(element.querySelector('[roundScore]')?.textContent).toBe('+850 pts');
      expect(button('Piste suivante')).toBeDefined();
      expect(element.querySelector('[data-testid="guess-time-chart"]')).not.toBeNull();
      expect(audio.calls.at(-1)).toBe('playFull');
    });

    it('rien à révéler avant que le serveur ait répondu', () => {
      expect(element.querySelector('[data-testid="reveal"]')).toBeNull();
    });
  });

  it('un nouveau morceau repart d\'une saisie vide', () => {
    start();
    emit('finished', 0.5);
    type('Daft Punk');
    expect(input().value).toBe('Daft Punk');

    start({ trackId: 8 });
    emit('finished', 0.5);

    expect(input().value).toBe('');
  });

  describe('en ligne (le mode Run)', () => {
    beforeEach(() => {
      fixture.componentInstance.layout.set('inline');
      start({ listen: { steps: [10], extendable: false } });
    });

    it('toute la manche dans une carte, le coin du mode en haut à droite, sans repères ni « écouter plus »', () => {
      const card = element.querySelector<HTMLElement>('[data-testid="track-round"]')!;
      expect(card.classList).toContain('inline-frame');
      expect(card.querySelector('[roundCorner]')?.textContent).toBe('0:45');
      expect(card.querySelector('app-round-player')).not.toBeNull();
      expect(card.querySelector('form')).not.toBeNull();
      expect(element.querySelectorAll('[data-testid="step-mark"]')).toHaveLength(0);
      expect(button('▶')).toBeUndefined();
    });

    it('le bord s\'éclaircit quand le mode le demande', () => {
      fixture.componentInstance.alert.set(true);
      refresh();

      expect(element.querySelector('[data-testid="track-round"]')?.classList).toContain('alert');
    });

    it('la révélation du mode prend la place du lecteur, dans la carte', () => {
      emit('playing', 1);
      type('Daft Punk - Get Lucky');
      submitForm();
      store.reveal();
      refresh();

      expect(element.querySelector('app-round-player')).toBeNull();
      expect(element.querySelector('[roundReveal]')?.textContent).toBe('Révélation du mode');
      expect(element.querySelector('[roundCorner]')).toBeNull();
    });

    it('le temps écoulé envoie la saisie telle quelle, une seule fois', () => {
      emit('playing', 1);
      type('Daft');
      fixture.componentInstance.timeUp.set(true);
      refresh();
      fixture.componentInstance.timeUp.set(false);
      refresh();
      fixture.componentInstance.timeUp.set(true);
      refresh();

      expect(fixture.componentInstance.answered).toHaveLength(1);
      expect(fixture.componentInstance.answered[0]).toMatchObject({ artist: 'Daft', title: null });
      expect(element.textContent).not.toContain('gameplay.answer.emptyConfirm');
    });
  });
});
