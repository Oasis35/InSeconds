import { gsap } from 'gsap';
import { animateTrackChange } from './track-change';

const flag = globalThis.window as { __disableAnimations?: boolean };

describe('animateTrackChange', () => {
  let page: HTMLElement;

  beforeEach(() => {
    page = document.createElement('div');
    page.innerHTML = `
      <main>
        <div data-motion="progress-current" style="width:40px;height:3px"></div>
        <div data-motion="round"><div data-motion="reveal" data-testid="reveal-tile"><button data-testid="inner">Artiste</button></div></div>
      </main>`;
    document.body.append(page);
  });
  afterEach(() => {
    gsap.globalTimeline.getChildren().forEach(animation => animation.kill());
    page.remove();
    delete flag.__disableAnimations;
  });

  const copies = () => Array.from(page.querySelectorAll<HTMLElement>('main > [data-motion="reveal"]'));

  it("envoie une copie de la réponse vers son trait, sans prise au toucher ni repère de test en double, puis l'enlève", () => {
    animateTrackChange(page);

    const [copy] = copies();
    expect([copy.inert, copy.getAttribute('aria-hidden'), copy.style.pointerEvents]).toEqual([true, 'true', 'none']);
    expect(page.querySelectorAll('[data-testid="inner"]')).toHaveLength(1);

    gsap.getTweensOf(copy)[0].progress(1);
    expect(copies()).toEqual([]);
  });

  it('le morceau suivant part de la droite et finit à sa place, sans style laissé', () => {
    animateTrackChange(page);
    const round = page.querySelector<HTMLElement>('[data-motion="round"]')!;
    expect(gsap.getProperty(round, 'xPercent')).toBe(110);

    gsap.getTweensOf(round).forEach(tween => tween.progress(1));
    expect(round.style.transform).toBe('');
  });

  it('en mouvement réduit, le morceau suivant est simplement là', () => {
    flag.__disableAnimations = true;
    animateTrackChange(page);

    expect(copies()).toEqual([]);
    expect(page.querySelector<HTMLElement>('[data-motion="round"]')!.style.transform).toBe('');
  });

  it("sans réponse à l'écran, rien ne casse", () => {
    page.innerHTML = '';
    expect(() => animateTrackChange(page)).not.toThrow();
  });
});
