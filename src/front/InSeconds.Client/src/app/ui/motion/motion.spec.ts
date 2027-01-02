import { gsap } from 'gsap';
import { AnswerReveal, cheer, climb, countDown, dealIn, enterHomeCard, fadeAway, fillBarsInTurn, fillTogether, fillCalendar, fillRing, flare, glide, growWhenSeen, land, parade, pressIn, revealAnswer, settleIn, shake, tossAside, turnPage } from './motion';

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

  it('le départ d\'un mouvement est posé tout de suite, même si GSAP n\'a pas encore rendu l\'image en cours', () => {
    gsap.ticker.frame++;

    pressIn(element);

    expect(Number(gsap.getProperty(element, 'scaleY'))).toBeGreaterThan(3);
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

  it('une ligne qui glisse part de son ancienne place, et ne garde rien à la fin', () => {
    glide(element, 40);
    expect(gsap.getProperty(element, 'y')).toBe(40);

    gsap.getTweensOf(element).forEach(tween => tween.progress(1));
    expect(element.style.transform).toBe('');
    expect(element.style.color).toBe('red');
  });

  it("ce qui arrive se pose d'en haut ou d'en bas ; rien ne bouge en mouvement réduit", () => {
    land([element], 'above');
    expect(gsap.getProperty(element, 'y')).toBe(-12);
    gsap.getTweensOf(element).forEach(tween => tween.progress(1));
    expect([element.style.transform, element.style.opacity]).toEqual(['', '']);

    flag.__disableAnimations = true;
    land([element], 'below');
    glide(element, 40);
    expect(gsap.isTweening(element)).toBe(false);
  });

  it('en mouvement réduit, les barres ne bougent pas', () => {
    flag.__disableAnimations = true;
    const bar = document.createElement('i');

    fillBarsInTurn([bar]);

    expect(bar.style.transform).toBe('');
    expect(bar.style.opacity).toBe('');
  });

  it('un trait qui prend sa couleur revient à sa taille', () => {
    pressIn(element);
    expect(gsap.getProperty(element, 'scaleY')).toBeCloseTo(3.4);

    gsap.getTweensOf(element).forEach(tween => tween.progress(1));
    expect(element.style.transform).toBe('');
  });

  describe('la révélation d\'une réponse', () => {
    let root: HTMLElement;

    function parts(found: AnswerReveal['found'], from: DOMRect | null = new DOMRect(150, 300, 72, 72)): AnswerReveal {
      root.innerHTML = `
        <style>.ring, .disc { opacity: 0 }</style>
        <div class="cover" style="width:84px;height:84px;position:relative"><i class="ring"></i><b class="disc"></b></div>
        <p class="line">Artiste</p><p class="line">Titre</p>
        <svg><path pathLength="1" d="M0 0l9 9"></path></svg>
        <u class="bar"></u><u class="bar"></u>`;
      const all = <T extends Element>(selector: string) => Array.from(root.querySelectorAll<T>(selector));
      return {
        cover: all<HTMLElement>('.cover')[0], disc: all<HTMLElement>('.disc')[0], from,
        lines: all('.line'), marks: all('path'), bars: all('.bar'), rings: all('.ring'), found,
      };
    }

    const moving = () => Array.from(root.querySelectorAll('*')).filter(x => gsap.isTweening(x));

    beforeEach(() => {
      root = document.createElement('div');
      document.body.append(root);
    });
    afterEach(() => root.remove());

    it('la pochette part de la place du bouton du lecteur, cachée par son disque', () => {
      const given = parts('all');
      const place = given.cover!.getBoundingClientRect();
      const stop = revealAnswer(given);

      expect(gsap.getProperty(given.cover, 'x')).toBeCloseTo(150 + 36 - (place.x + place.width / 2), 0);
      expect(gsap.getProperty(given.cover, 'scale')).toBeCloseTo(72 / 84, 2);
      expect(given.disc!.style.opacity).toBe('1');
      stop();
    });

    it.each(['all', 'half', 'none'] as const)('à la fin (%s), tout est à sa place, sans style laissé', found => {
      const given = parts(found);
      revealAnswer(given);
      gsap.globalTimeline.getChildren(false).forEach(animation => animation.progress(1));

      expect(given.cover!.style.transform).toBe('');
      expect(given.cover!.style.position).toBe('relative');
      expect([...given.lines, ...given.bars].map(x => x.style.transform + x.style.opacity).join('')).toBe('');
      expect(getComputedStyle(given.marks[0]).strokeDasharray).toBe('none');
      expect(Number(getComputedStyle(given.disc!).opacity) + Number(getComputedStyle(given.rings[0]).opacity)).toBe(0);
    });

    it('sans la place du lecteur (reprise, pas de pochette), rien ne casse', () => {
      const given = parts('half', null);
      revealAnswer(given)();
      expect(() => revealAnswer({ ...given, cover: null, disc: null })()).not.toThrow();
    });

    it('en mouvement réduit, tout est posé', () => {
      flag.__disableAnimations = true;
      revealAnswer(parts('all'));
      expect(moving()).toEqual([]);
    });
  });

  describe('la fin de partie', () => {
    const finish = () => gsap.globalTimeline.getChildren(false).forEach(animation => animation.progress(1));
    const list = () => {
      element.innerHTML = '<p style="height:40px;margin:0"></p>'.repeat(3);
      return Array.from(element.children) as HTMLElement[];
    };

    it('le défilé monte le total jusqu\'à la somme des points, puis prévient', () => {
      const totals: number[] = [];
      const onEnd = vi.fn();
      parade({ cards: list(), points: [1000, 0, 850], missed: [false, true, false], onTotal: total => totals.push(total), onEnd });
      expect(onEnd).not.toHaveBeenCalled();
      finish();

      expect(totals.at(-1)).toBe(1850);
      expect(onEnd).toHaveBeenCalledTimes(1);
    });

    it('le défilé arrêté ne prévient pas', () => {
      const onEnd = vi.fn();
      parade({ cards: list(), points: [1, 2, 3], missed: [false, false, false], onTotal: vi.fn(), onEnd })();
      finish();

      expect(onEnd).not.toHaveBeenCalled();
    });

    it('la ligne part du bas de celles qu\'elle dépasse, qui remontent d\'un cran, et tout finit à sa place', () => {
      const [mine, ...passed] = list();
      const onStart = vi.fn();
      climb(mine, passed, 1, onStart);

      expect(gsap.getProperty(mine, 'y')).toBe(80);
      expect(passed.map(row => gsap.getProperty(row, 'y'))).toEqual([-40, -40]);
      expect(onStart).not.toHaveBeenCalled();
      finish();
      expect([mine, ...passed].map(row => row.style.transform)).toEqual(['', '', '']);
    });

    it('le score et la flamme reprennent leur taille, et la flamme prévient à son plus haut', () => {
      const onPeak = vi.fn();
      cheer(element);
      expect(gsap.getProperty(element, 'scale')).toBeCloseTo(1.35);
      finish();
      flare(element, 0.5, onPeak);
      expect(onPeak).not.toHaveBeenCalled();
      finish();

      expect(onPeak).toHaveBeenCalledTimes(1);
      expect(element.style.transform).toBe('');
      expect(element.style.color).toBe('red');
    });

    it('en mouvement réduit, tout est déjà à sa fin', () => {
      flag.__disableAnimations = true;
      const calls: string[] = [];
      const [mine, ...passed] = list();
      parade({ cards: [mine], points: [700], missed: [false], onTotal: total => calls.push(`total ${total}`), onEnd: () => calls.push('fin') });
      flare(element, 1, () => calls.push('flamme'));
      fadeAway(element, () => calls.push('effacé'));
      climb(mine, passed);
      cheer(element);

      expect(calls).toEqual(['total 700', 'fin', 'flamme', 'effacé']);
      expect(gsap.isTweening(mine) || gsap.isTweening(element)).toBe(false);
    });
  });

  describe('la première ouverture du jour', () => {
    const finish = () => gsap.globalTimeline.getChildren(false).forEach(animation => animation.progress(1));

    it('la page tourne, prévient de profil, les heures descendent, le bouton se pose, sans style laissé', () => {
      const values: number[] = [];
      const calls: string[] = [];
      const button = document.createElement('button');
      element.append(button);
      turnPage(element, () => calls.push('profil'));
      countDown(24, 5, value => values.push(value), () => calls.push('heures'));
      settleIn(button);
      fillTogether([button]);
      expect(calls).toEqual([]);
      finish();

      expect(calls.sort()).toEqual(['heures', 'profil']);
      expect(values.at(-1)).toBe(5);
      expect(element.style.transform).toBe('');
      expect(button.style.transform + button.style.transition).toBe('');
    });

    it('en mouvement réduit, ou sans rien à descendre : tout de suite la fin', () => {
      const onEnd = vi.fn();
      countDown(24, 24, vi.fn(), onEnd);
      flag.__disableAnimations = true;
      turnPage(element, onEnd);
      countDown(24, 5, vi.fn(), onEnd);
      settleIn(element);

      expect(onEnd).toHaveBeenCalledTimes(3);
      expect(gsap.isTweening(element)).toBe(false);
    });
  });

  describe('les écrans calmes', () => {
    const bars = () => {
      element.innerHTML = '<i style="display:block;height:20px"></i><i style="display:block;height:20px"></i>';
      return Array.from(element.children) as HTMLElement[];
    };

    it.each(['up', 'light', 'draw'] as const)('« %s » attend d\'être à l\'écran, puis ne laisse aucun style de mouvement', async growth => {
      element.style.marginTop = '5000px';
      const parts = bars();
      const before = parts[0].style.cssText;
      growWhenSeen(element, parts, growth);
      expect(parts[0].style.cssText).not.toBe(before);
      await new Promise(resolve => setTimeout(resolve, 150));
      expect(gsap.getTweensOf(parts[0])[0].progress()).toBe(0);

      element.scrollIntoView();
      await vi.waitFor(() => expect(parts.map(part => part.style.transform + part.style.opacity + part.style.clipPath).join('')).toBe(''), { timeout: 3000 });
      window.scrollTo(0, 0);
    });

    it('un anneau arrêté en chemin montre la vraie mesure', () => {
      const stop = fillRing(element, '62%');
      expect(element.style.getPropertyValue('--ratio')).toBe('0%');
      stop();
      expect(element.style.getPropertyValue('--ratio')).toBe('62%');
    });

    it('la carte jugée laisse une copie qui part, la suivante se pose', async () => {
      const [card] = bars();
      tossAside(card, 'left');
      const copy = document.body.lastElementChild as HTMLElement;
      expect(copy).not.toBe(element);
      expect(copy.inert).toBe(true);
      dealIn(card);
      expect(card.style.opacity).toBe('0');
      await vi.waitFor(() => expect(copy.isConnected).toBe(false));
      gsap.getTweensOf(card).forEach(tween => tween.progress(1));
      expect(card.style.opacity + card.style.transform).toBe('');
    });

    it('en mouvement réduit, tout est déjà dessiné', () => {
      flag.__disableAnimations = true;
      const parts = bars();
      growWhenSeen(element, parts, 'up')();
      fillCalendar(parts, parts[0])();
      fillRing(element, '62%')();
      tossAside(parts[0], 'right');
      dealIn(parts[0]);
      expect(element.style.getPropertyValue('--ratio')).toBe('');
      expect(parts.map(part => part.style.transform).join('')).toBe('');
      expect(document.body.lastElementChild).toBe(element);
    });
  });
});
