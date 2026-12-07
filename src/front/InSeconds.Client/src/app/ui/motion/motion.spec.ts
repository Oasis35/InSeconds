import { gsap } from 'gsap';
import { enterHomeCard, fillBarsInTurn, shake } from './motion';

const flag = globalThis.window as { __disableAnimations?: boolean };

describe('motion', () => {
  let element: HTMLElement;

  beforeEach(() => {
    element = document.createElement('div');
    element.style.color = 'red';
    document.body.append(element);
  });

  afterEach(() => {
    gsap.killTweensOf(element);
    element.remove();
    delete flag.__disableAnimations;
  });

  it('le champ qui tremble revient à sa place, sans style laissé', async () => {
    shake(element);
    await new Promise(resolve => setTimeout(resolve, 450));

    expect(element.style.transform).toMatch(/^(translate\(0px, 0px\))?$/);
    expect(element.style.color).toBe('red');
  });

  it('en mouvement réduit, le champ ne tremble pas', () => {
    flag.__disableAnimations = true;

    shake(element);

    expect(gsap.isTweening(element)).toBe(false);
  });

  it("une carte d'accueil ne garde ni décalage ni transparence à la fin, et garde ses autres styles", () => {
    enterHomeCard(element);
    gsap.getTweensOf(element).forEach(tween => tween.progress(1));

    expect(element.style.transform).toBe('');
    expect(element.style.opacity).toBe('');
    expect(element.style.color).toBe('red');
  });

  it('des barres remplies à la suite ne gardent aucun style à la fin', async () => {
    const root = document.createElement('div');
    root.innerHTML = '<i></i><i></i><i></i>';
    document.body.append(root);

    fillBarsInTurn(Array.from(root.querySelectorAll<HTMLElement>('i')));
    await new Promise(resolve => setTimeout(resolve, 50));
    gsap.globalTimeline.getChildren().forEach(tween => tween.progress(1));

    for (const bar of Array.from(root.querySelectorAll<HTMLElement>('i'))) {
      expect(bar.style.transform).toBe('');
      expect(bar.style.opacity).toBe('');
    }
    root.remove();
  });

  it('en mouvement réduit, les barres ne bougent pas', () => {
    flag.__disableAnimations = true;
    const bar = document.createElement('i');

    fillBarsInTurn([bar]);

    expect(bar.style.transform).toBe('');
    expect(bar.style.opacity).toBe('');
  });
});
