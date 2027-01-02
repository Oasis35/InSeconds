import { gsap } from 'gsap';
import { motionReduced } from './reduced-motion';

/**
 * Les animations du site, sur GSAP : de petits gestes physiques (une carte qui monte, un champ qui tremble, un chiffre qui marque un temps fort),
 * jamais de lueur ; un rebond léger est réservé à une réussite ou à la première ouverture du jour. Seuls `transform` et `opacity` bougent (plus le tracé d'un petit dessin ou d'une courbe, et
 * l'anneau d'un décompte, `onEachFrame`), et rien ne s'anime entre un clic et le son qu'il lance. En mouvement réduit (et dans les tests de bout en bout), tout est posé sans animation.
 */

// GSAP remet parfois à l'image suivante le départ d'un mouvement (`lazy`) : ici, il est posé tout de suite, rien ne s'affiche entre-temps à sa place finale.
gsap.defaults({ lazy: false });

/** La courbe des entrées : rapide au départ, posée à l'arrivée. */
const SETTLE = 'power3.out';
const MOVED = 'opacity,transform';
const MOVED_BY_SCALE = 'transform,transformOrigin';
/** Le rebond léger d'une réussite : il dépasse un peu sa place, puis s'y pose. */
const REJOICE = 'back.out(3)';
/** La première ouverture du jour : un rebond à peine visible. */
const OPENING = 'back.out(1.6)';

/** Une carte de l'accueil qui monte à sa place, l'une après l'autre (`delay` en secondes). Rien en mouvement réduit. */
export function enterHomeCard(element: HTMLElement, delay = 0): void {
  if (motionReduced()) return;
  gsap.from(element, { y: 16, opacity: 0, duration: 0.42, delay, ease: SETTLE, clearProps: MOVED });
}

/** Des barres qui se remplissent l'une après l'autre, de gauche à droite (le score qu'on va partager). `delay` en secondes. */
export function fillBarsInTurn(elements: readonly HTMLElement[], delay = 0): void {
  if (motionReduced() || elements.length === 0) return;
  gsap.from(elements, { scaleX: 0, transformOrigin: 'left center', duration: 0.3, delay, stagger: 0.12, ease: SETTLE, clearProps: 'transform' });
}

/** Le champ de saisie tremble une fois, léger (une réponse qui ne passe pas, mais sans brusquerie) : environ 300 ms. */
export function shake(element: HTMLElement): void {
  if (motionReduced()) return;
  gsap.fromTo(element, { x: 0 }, { keyframes: { x: [-5, 4, -3, 2, 0] }, duration: 0.3, ease: 'power1.inOut', clearProps: 'transform' });
}

/** Un chiffre qui change avec un petit temps fort (le décompte des dernières secondes). */
export function pop(element: HTMLElement): void {
  if (motionReduced()) return;
  gsap.fromTo(element, { scale: 1.15 }, { scale: 1, duration: 0.35, ease: SETTLE, clearProps: 'transform' });
}

/**
 * Les lignes du calcul des points d'un morceau (palier, moitié, seconde tentative) qui se posent l'une après l'autre, avant que le score ne
 * descende au résultat. `delay` en secondes.
 */
export function explainScore(lines: readonly HTMLElement[], delay = 0.2): void {
  if (motionReduced() || lines.length === 0) return;
  gsap.from(lines, { opacity: 0, y: 4, duration: 0.25, stagger: 0.3, delay, ease: SETTLE, clearProps: MOVED });
}

/** Une ligne d'un classement qui change de place : elle part d'où elle était (`from`, en pixels) et glisse jusqu'à la sienne. */
export function glide(element: HTMLElement, from: number): void {
  if (motionReduced()) return;
  gsap.fromTo(element, { y: from }, { y: 0, duration: 0.42, ease: SETTLE, clearProps: 'transform', overwrite: 'auto' });
}

/** Quelque chose qui vient d'arriver se pose à sa place : d'en haut (un joueur sur la ligne du temps) ou d'en bas (une réaction, des points). */
export function land(elements: readonly HTMLElement[], from: 'above' | 'below'): void {
  if (motionReduced() || elements.length === 0) return;
  gsap.from(elements, { y: from === 'above' ? -12 : 10, opacity: 0, duration: 0.35, stagger: 0.1, ease: SETTLE, clearProps: MOVED });
}

/** Rappelle `update` à chaque image, pour ce qui suit une horloge (un décompte). Rien en mouvement réduit. Rend de quoi l'arrêter. */
export function onEachFrame(update: () => void): () => void {
  if (motionReduced()) return () => undefined;
  gsap.ticker.add(update);
  return () => gsap.ticker.remove(update);
}

/** Un petit trait qui prend sa couleur : il s'épaissit d'un coup, puis reprend sa taille. */
export function pressIn(element: HTMLElement): void {
  if (motionReduced()) return;
  gsap.fromTo(element, { scaleY: 3.4 }, { scaleY: 1, duration: 0.5, ease: SETTLE, clearProps: 'transform', overwrite: 'auto' });
}

/** Ce que la révélation d'une réponse anime ; une partie absente (pas de pochette, pas de graphique) est vide. */
export interface AnswerReveal {
  /** La pochette et, posé dessus, le disque du lecteur dont elle est le verso. */
  readonly cover: HTMLElement | null;
  readonly disc: HTMLElement | null;
  /** La place du bouton du lecteur à l'écran juste avant la révélation ; sans elle, la pochette se pose sur place. */
  readonly from: DOMRect | null;
  /** L'artiste puis le titre, et leurs ✓ ou ✕ (des tracés de longueur 1). */
  readonly lines: readonly HTMLElement[];
  readonly marks: readonly SVGElement[];
  readonly bars: readonly HTMLElement[];
  /** Les anneaux qui partent de la pochette quand tout est trouvé. */
  readonly rings: readonly HTMLElement[];
  readonly found: 'all' | 'half' | 'none';
}

/** L'arrivée de la pochette : le verdict (rebond, secousse) se joue quand elle se pose. */
const LANDING = 0.45;

/**
 * La réponse se révèle : le disque du lecteur s'envole, se retourne et devient la pochette ; l'artiste et le titre arrivent, leurs marques se
 * dessinent ; la pochette réagit au résultat, puis les barres du graphique poussent. Tout est déjà en place et utilisable dessous : rien n'attend
 * la fin. Rend de quoi l'arrêter (la carte peut partir avant).
 */
export function revealAnswer(parts: AnswerReveal): () => void {
  if (motionReduced()) return () => undefined;
  const { cover, disc, from, lines, marks, bars, rings, found } = parts;
  const timeline = gsap.timeline();

  if (cover) {
    const to = cover.getBoundingClientRect();
    if (from && disc && to.width > 0) {
      const start = { x: from.x + from.width / 2 - (to.x + to.width / 2), y: from.y + from.height / 2 - (to.y + to.height / 2), scale: from.width / to.width };
      gsap.set(disc, { opacity: 1 });
      timeline
        .fromTo(cover, { ...start, transformPerspective: 700 }, { x: 0, y: 0, scale: 1, duration: LANDING, ease: 'power3.inOut' }, 0)
        .fromTo(cover, { rotationY: 0 }, { rotationY: 90, duration: LANDING / 2, ease: 'power1.in' }, 0)
        .set(disc, { clearProps: 'opacity' }, LANDING / 2)
        .fromTo(cover, { rotationY: -90 }, { rotationY: 0, duration: LANDING / 2, ease: 'power1.out', immediateRender: false }, LANDING / 2);
    } else {
      timeline.from(cover, { scale: 0.7, opacity: 0, duration: LANDING, ease: SETTLE, clearProps: 'opacity' }, 0);
    }
    if (found === 'all') {
      timeline
        .to(cover, { scale: 1.2, duration: 0.16, ease: 'power2.out' }, LANDING)
        .to(cover, { scale: 1, duration: 0.5, ease: REJOICE })
        .fromTo(rings, { scale: 1, opacity: 0.9 }, { scale: 1.9, opacity: 0, duration: 0.7, stagger: 0.16, ease: 'power2.out', immediateRender: false, clearProps: MOVED }, LANDING);
    } else if (found === 'half') {
      timeline.fromTo(cover, { scale: 1.1 }, { scale: 1, duration: 0.35, ease: SETTLE, immediateRender: false }, LANDING);
    } else {
      timeline.to(cover, { keyframes: { x: [0, -9, 8, -6, 4, 0] }, duration: 0.4, ease: 'power1.inOut' }, LANDING);
    }
    timeline.set(cover, { clearProps: 'transform' });
  }

  timeline
    .from(lines, { opacity: 0, x: 18, duration: 0.25, stagger: 0.14, ease: SETTLE, clearProps: MOVED }, 0.2)
    .fromTo(marks, { strokeDasharray: 1, strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.2, stagger: 0.07, ease: 'none', clearProps: 'strokeDasharray,strokeDashoffset' }, 0.34);
  if (bars.length) timeline.from(bars, { scaleY: 0, transformOrigin: '50% 100%', duration: 0.35, stagger: 0.045, ease: SETTLE, clearProps: 'transform' }, LANDING);
  return () => timeline.kill();
}

/** La copie d'un élément, posée par-dessus la page à la place de l'original, sans prise au toucher ni aux lecteurs d'écran : elle peut partir pendant que l'original change. */
function ghostOf(element: HTMLElement, place = element.getBoundingClientRect()): HTMLElement {
  const copy = element.cloneNode(true) as HTMLElement;
  for (const part of [copy, ...Array.from(copy.querySelectorAll<HTMLElement>('[data-testid]'))]) delete part.dataset['testid'];
  copy.setAttribute('aria-hidden', 'true');
  copy.inert = true;
  Object.assign(copy.style, { position: 'fixed', left: `${place.x}px`, top: `${place.y}px`, width: `${place.width}px`, margin: '0', zIndex: '30', pointerEvents: 'none' });
  (element.closest('main') ?? document.body).append(copy);
  return copy;
}

/**
 * Une carte s'en va dans un petit trait : c'est une copie qui vole, posée par-dessus la page, sans prise au toucher ni aux lecteurs d'écran. L'original
 * peut donc disparaître tout de suite, et ce qui le remplace n'attend rien.
 */
export function flyInto(card: HTMLElement, target: HTMLElement): void {
  if (motionReduced()) return;
  const from = card.getBoundingClientRect(), to = target.getBoundingClientRect();
  const copy = ghostOf(card, from);
  gsap.to(copy, {
    x: to.x + to.width / 2 - (from.x + from.width / 2), y: to.y + to.height / 2 - (from.y + from.height / 2), scale: 0.04, opacity: 0.2,
    duration: 0.28, ease: 'power1.in',
    onComplete: () => {
      copy.remove();
      pressIn(target);
    },
  });
}

/** L'écran suivant glisse depuis la droite jusqu'à sa place (le `overflow-x: clip` de la page cache ce qui dépasse), un instant après le départ du précédent : les deux ne se lisent pas l'un sur l'autre. */
export function slideIn(element: HTMLElement): void {
  if (motionReduced()) return;
  gsap.fromTo(element, { xPercent: 110 }, { xPercent: 0, duration: 0.34, delay: 0.12, ease: SETTLE, clearProps: 'transform', overwrite: 'auto' });
}

/** La fin de partie qui défile : les cartes des morceaux l'une après l'autre, et le total qui grimpe de leurs points. */
export interface Parade {
  readonly cards: readonly HTMLElement[];
  readonly points: readonly number[];
  /** Rien trouvé sur ce morceau : sa carte fait non de la tête. */
  readonly missed: readonly boolean[];
  readonly onTotal: (total: number) => void;
  readonly onEnd: () => void;
}

/** Chaque carte reste ce temps à l'écran ; un long défi les resserre, le défilé entier ne dépasse pas `PARADE_MAX`. */
const PARADE_STEP = 0.72;
const PARADE_MAX = 3.6;

/** Joue le défilé et rend de quoi l'arrêter sans appeler `onEnd`. En mouvement réduit, il est déjà fini. */
export function parade({ cards, points, missed, onTotal, onEnd }: Parade): () => void {
  const totals = points.map((_, at) => points.slice(0, at + 1).reduce((sum, value) => sum + value, 0));
  if (motionReduced() || cards.length === 0) {
    onTotal(totals.at(-1) ?? 0);
    onEnd();
    return () => undefined;
  }
  const step = Math.min(PARADE_STEP, PARADE_MAX / cards.length);
  const counter = { value: 0 };
  const timeline = gsap.timeline({ onComplete: onEnd });
  cards.forEach((card, at) => {
    const start = at * step;
    timeline
      .fromTo(card, { opacity: 0, xPercent: 60, scale: 0.85 }, { opacity: 1, xPercent: 0, scale: 1, duration: step * 0.38, ease: SETTLE }, start)
      .to(counter, { value: totals[at], duration: step * 0.5, ease: 'power2.out', onUpdate: () => onTotal(Math.round(counter.value)) }, start + step * 0.28);
    if (missed[at]) timeline.to(card, { keyframes: { x: [-9, 8, -5, 0] }, duration: step * 0.4 }, start + step * 0.38);
    timeline.to(card, { opacity: 0, xPercent: -60, duration: step * 0.2, ease: 'power2.in' }, start + step * 0.82);
  });
  return () => timeline.kill();
}

/** Ce qui couvrait la page s'efface, puis `onGone`. */
export function fadeAway(element: HTMLElement, onGone: () => void): void {
  if (motionReduced()) return onGone();
  gsap.to(element, { opacity: 0, duration: 0.25, ease: 'power1.in', onComplete: onGone });
}

/** Le score final marque le coup : il arrive trop grand, puis se pose avec un rebond léger. */
export function cheer(element: HTMLElement): void {
  if (motionReduced()) return;
  gsap.fromTo(element, { scale: 1.35 }, { scale: 1, transformOrigin: 'left bottom', duration: 0.55, ease: REJOICE, clearProps: MOVED_BY_SCALE });
}

/** La flamme de la série s'enfle d'un coup (`onPeak` : le nombre prend son jour de plus), puis reprend sa taille. `delay` en secondes. */
export function flare(element: HTMLElement, delay: number, onPeak: () => void): void {
  if (motionReduced()) return onPeak();
  gsap.timeline({ delay })
    .to(element, { scale: 1.9, transformOrigin: 'center bottom', duration: 0.18, ease: 'power2.out', onComplete: onPeak })
    .to(element, { scale: 1, duration: 0.55, ease: REJOICE, clearProps: MOVED_BY_SCALE });
}

/**
 * Une ligne de classement monte à sa place : elle part de la dernière des lignes dépassées, qui descendent chacune d'un cran. Les lignes sont déjà
 * dans leur ordre final ; `onStart` au départ du mouvement, `delay` en secondes.
 */
export function climb(row: HTMLElement, passed: readonly HTMLElement[], delay = 0, onStart: () => void = () => undefined): void {
  if (motionReduced() || passed.length === 0) return;
  const places = [row, ...passed];
  const tops = places.map(place => place.offsetTop);
  gsap.timeline({ delay, onStart })
    .fromTo(row, { y: (tops.at(-1) ?? 0) - tops[0] }, { y: 0, duration: 0.6, ease: 'power3.inOut' }, 0.3)
    .fromTo(passed, { y: at => tops[at] - tops[at + 1] }, { y: 0, duration: 0.5, ease: 'power3.inOut', clearProps: 'transform' }, 0.3)
    .fromTo(row, { scale: 1 }, { scale: 1.04, duration: 0.14, yoyo: true, repeat: 1, immediateRender: false }, '>')
    .set(row, { clearProps: 'transform' });
}

/** Des barres qui se remplissent presque ensemble, de gauche à droite, un léger décalage de l'une à l'autre (un classement qui s'ouvre). */
export function fillTogether(elements: readonly HTMLElement[]): void {
  if (motionReduced() || elements.length === 0) return;
  gsap.fromTo(elements, { scaleX: 0 }, { scaleX: 1, transformOrigin: 'left center', duration: 0.6, stagger: 0.06, ease: 'power2.out', clearProps: MOVED_BY_SCALE, overwrite: 'auto' });
}

/** Une petite tuile tourne comme une page de calendrier ; `onEdge` quand elle est de profil, le moment de changer ce qu'elle dit. */
export function turnPage(element: HTMLElement, onEdge: () => void): void {
  if (motionReduced()) return onEdge();
  gsap.timeline({ delay: 0.45 })
    .fromTo(element, { rotationX: 0, transformPerspective: 260 }, { rotationX: -90, duration: 0.22, ease: 'power2.in', onComplete: onEdge })
    .fromTo(element, { rotationX: 90 }, { rotationX: 0, duration: 0.5, ease: OPENING, immediateRender: false })
    .set(element, { clearProps: 'transform' });
}

/** Un nombre entier qui descend jusqu'à sa valeur (`onEnd` : la vraie valeur reprend la main). */
export function countDown(from: number, to: number, onValue: (value: number) => void, onEnd: () => void): void {
  if (motionReduced() || from <= to) return onEnd();
  const counter = { value: from };
  gsap.to(counter, { value: to, duration: 0.9, delay: 0.5, ease: 'power2.out', onUpdate: () => onValue(Math.round(counter.value)), onComplete: onEnd });
}

/** Le bouton de la page se pose avec un rebond léger ; il reste visible et se touche dès la première image. */
export function settleIn(element: HTMLElement): void {
  if (motionReduced()) return;
  // Les transitions CSS du bouton (survol) ne doivent pas lisser le mouvement.
  gsap.set(element, { transition: 'none' });
  gsap.fromTo(element, { y: 22, scale: 0.94 }, { y: 0, scale: 1, duration: 0.5, delay: 0.15, ease: OPENING, clearProps: 'transform,transition' });
}

/** Ce qui vient d'être jugé s'en va du côté de la réponse touchée : une copie, l'original montre déjà le suivant (`dealIn`). */
export function tossAside(element: HTMLElement, side: 'left' | 'down' | 'right'): void {
  if (motionReduced()) return;
  const copy = ghostOf(element);
  const away = { left: { xPercent: -115, rotation: -8 }, down: { y: 110, scale: 0.9 }, right: { xPercent: 115, rotation: 8 } }[side];
  gsap.to(copy, { ...away, opacity: 0, duration: 0.32, ease: 'power2.in', onComplete: () => copy.remove() });
}

/** La carte suivante se pose à la place de celle qui part. */
export function dealIn(element: HTMLElement): void {
  if (motionReduced()) return;
  gsap.fromTo(element, { opacity: 0, scale: 0.88 }, { opacity: 1, scale: 1, duration: 0.35, delay: 0.14, ease: SETTLE, clearProps: MOVED, overwrite: 'auto' });
}

/** Comment un dessin se fait : des barres poussent vers le haut, des traits s'allument l'un après l'autre, une courbe se trace de gauche à droite. */
export type Growth = 'up' | 'light' | 'draw';
const GROWTHS: Readonly<Record<Growth, readonly [gsap.TweenVars, gsap.TweenVars]>> = {
  up: [{ scaleY: 0, transformOrigin: 'center bottom' }, { scaleY: 1, duration: 0.5, ease: SETTLE, clearProps: MOVED_BY_SCALE }],
  light: [{ opacity: 0.1, scaleY: 0.3 }, { opacity: 1, scaleY: 1, duration: 0.25, ease: SETTLE, clearProps: MOVED }],
  draw: [{ clipPath: 'inset(0% 100% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 1, ease: 'power2.inOut', clearProps: 'clipPath' }],
};

/** Rappelle `onSeen` la première fois que `element` entre à l'écran. Rend de quoi l'oublier. */
function whenSeen(element: HTMLElement, onSeen: () => void): () => void {
  const observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    observer.disconnect();
    onSeen();
  }, { threshold: 0.25 });
  observer.observe(element);
  return () => observer.disconnect();
}

/** `elements` se dessinent quand `root` entre à l'écran. Rend de quoi l'arrêter. */
export function growWhenSeen(root: HTMLElement, elements: readonly HTMLElement[], growth: Growth): () => void {
  if (motionReduced() || elements.length === 0) return () => undefined;
  const [from, to] = GROWTHS[growth];
  const tween = gsap.fromTo(elements, from, { ...to, stagger: { amount: Math.min(0.5, elements.length * 0.04) }, paused: true });
  const forget = whenSeen(root, () => tween.play());
  return () => {
    forget();
    tween.kill();
  };
}

/** Un anneau se remplit jusqu'à `percent` (sa variable CSS `--ratio`) quand il entre à l'écran ; arrêté, il montre tout de suite la vraie mesure. */
export function fillRing(ring: HTMLElement, percent: string): () => void {
  if (motionReduced()) return () => undefined;
  const tween = gsap.fromTo(ring, { '--ratio': '0%', scale: 0.8 }, { '--ratio': percent, scale: 1, duration: 0.9, ease: 'power2.out', clearProps: 'transform', paused: true });
  const forget = whenSeen(ring, () => tween.play());
  return () => {
    forget();
    tween.progress(1).kill();
  };
}

/** Les jours d'un mois arrivent l'un après l'autre, puis le meilleur marque le coup. */
export function fillCalendar(days: readonly HTMLElement[], best: HTMLElement | null): () => void {
  if (motionReduced() || days.length === 0) return () => undefined;
  const timeline = gsap.timeline().from(days, { scale: 0.3, opacity: 0, duration: 0.3, stagger: { amount: 0.55 }, ease: SETTLE, clearProps: MOVED });
  if (best) timeline.to(best, { scale: 1.3, duration: 0.16, yoyo: true, repeat: 1 }).set(best, { clearProps: 'transform' });
  return () => timeline.progress(1).kill();
}
