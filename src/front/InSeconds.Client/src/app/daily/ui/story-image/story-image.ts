import { StoryData, StoryResult, StoryTrack } from '../../domain/story';
import { StoryTexts } from './story-texts';

/** Les trois images au choix. */
export const STORY_VARIANTS = ['score', 'challenge', 'seconds'] as const;
export type StoryVariant = (typeof STORY_VARIANTS)[number];

/** Le dessin se fait sur une page de 360 × 640, rendue trois fois plus grande : 1080 × 1920, le format d'une story. */
const WIDTH = 360;
const HEIGHT = 640;
const SCALE = 3;
const SITE = 'inseconds.cc';
/** Les bords qu'Instagram recouvre (nom du compte en haut, barre de réponse en bas). */
const TOP = 56;
const BOTTOM = 64;
const SIDE = 30;
const INNER = WIDTH - 2 * SIDE;

const FONTS = ['900 92px Archivo', '800 24px Poppins', '700 17px Poppins', '400 15px Inter', '600 16px "IBM Plex Mono"'];

interface Palette {
  readonly page: string;
  readonly hi: string;
  readonly muted: string;
  readonly player: string;
  readonly sound: string;
  readonly others: string;
  readonly success: string;
  readonly fail: string;
}

/** Les couleurs des tokens du thème : la même direction artistique que les écrans. */
function palette(): Palette {
  const styles = getComputedStyle(document.documentElement);
  const read = (token: string) => styles.getPropertyValue(token).trim();
  return {
    page: read('--bg-page'),
    hi: read('--text-hi'),
    muted: read('--text-muted'),
    player: read('--color-accent-3'),
    sound: read('--color-accent-2'),
    others: read('--color-violet'),
    success: read('--color-success'),
    fail: read('--color-fail'),
  };
}

const poppins = (size: number, weight = 700) => `${weight} ${size}px Poppins, system-ui, sans-serif`;
const inter = (size: number) => `400 ${size}px Inter, system-ui, sans-serif`;
const archivo = (size: number) => `900 ${size}px Archivo, Poppins, system-ui, sans-serif`;
const mono = (size: number) => `600 ${size}px "IBM Plex Mono", ui-monospace, monospace`;

class Pen {
  constructor(readonly ctx: CanvasRenderingContext2D, readonly colors: Palette) {}

  text(value: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = 'center', maxWidth = INNER): void {
    const ctx = this.ctx;
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(value, x, y, maxWidth);
  }

  /** Une phrase centrée dont une partie prend une autre couleur. */
  highlighted(value: string, part: string, y: number, font: string, color: string, highlight: string): void {
    const at = value.indexOf(part);
    if (at < 0) return this.text(value, WIDTH / 2, y, font, color);
    this.ctx.font = font;
    const pieces = [value.slice(0, at), part, value.slice(at + part.length)];
    const widths = pieces.map(p => this.ctx.measureText(p).width);
    let x = (WIDTH - widths.reduce((a, b) => a + b, 0)) / 2;
    pieces.forEach((piece, i) => {
      this.text(piece, x, y, font, i === 1 ? highlight : color, 'left');
      x += widths[i];
    });
  }

  box(x: number, y: number, width: number, height: number, radius: number, color: string, { glow = 0, alpha = 1 } = {}): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    if (glow) {
      ctx.shadowColor = color;
      ctx.shadowBlur = glow * SCALE;
    }
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, Math.min(radius, width / 2, height / 2));
    ctx.fill();
    ctx.restore();
  }

  /** Le rond « ? » d'un morceau qu'on n'a pas encore entendu. */
  mystery(x: number, y: number, size: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = this.colors.sound;
    ctx.lineWidth = 2;
    ctx.shadowColor = this.colors.sound;
    ctx.shadowBlur = 10 * SCALE;
    ctx.beginPath();
    ctx.arc(x, y, size / 2 - 1, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.restore();
    this.text('?', x, y + 1, poppins(size / 2, 800), this.colors.sound);
  }
}

/** Le décor : le fond de nuit, un halo violet en haut et la grille en perspective en bas. */
function background(pen: Pen): void {
  const { ctx, colors } = pen;
  ctx.fillStyle = colors.page;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  ctx.save();
  const halo = ctx.createRadialGradient(WIDTH / 2, 0, 0, WIDTH / 2, 0, 260);
  halo.addColorStop(0, colors.others);
  halo.addColorStop(1, 'transparent');
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, WIDTH, 260);

  const horizon = 500;
  ctx.globalAlpha = 0.14;
  ctx.strokeStyle = colors.sound;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let step = 0, y = horizon; y < HEIGHT; step++, y = horizon + step * step * 2.2 + step * 6) {
    ctx.moveTo(0, y);
    ctx.lineTo(WIDTH, y);
  }
  for (let i = -8; i <= 8; i++) {
    ctx.moveTo(WIDTH / 2 + i * 24, horizon);
    ctx.lineTo(WIDTH / 2 + i * 92, HEIGHT);
  }
  ctx.stroke();
  ctx.restore();
}

function header(pen: Pen, texts: StoryTexts): void {
  const { ctx, colors } = pen;
  ctx.save();
  ctx.letterSpacing = '5px';
  ctx.font = poppins(24, 800);
  const parts = ['IN', '//', 'SECONDS'];
  const widths = parts.map(p => ctx.measureText(p).width);
  let x = (WIDTH - widths.reduce((a, b) => a + b, 0)) / 2;
  parts.forEach((part, i) => {
    pen.text(part, x, TOP + 12, poppins(24, 800), i === 1 ? colors.player : colors.hi, 'left');
    x += widths[i];
  });
  ctx.restore();
  pen.text(texts.date, WIDTH / 2, TOP + 44, inter(15), colors.muted);
  pen.text(SITE, WIDTH / 2, HEIGHT - BOTTOM - 8, poppins(17), colors.hi);
}

/** Un bloc du corps d'une image : sa hauteur et son dessin à partir de son bord haut. */
interface Block {
  readonly height: number;
  readonly draw: (top: number) => void;
}

/** Empile les blocs et les centre entre l'en-tête et le pied. */
function stack(blocks: readonly Block[], gap: number): void {
  const from = TOP + 66;
  const to = HEIGHT - BOTTOM - 30;
  const height = blocks.reduce((sum, b) => sum + b.height, 0) + gap * (blocks.length - 1);
  let top = from + Math.max(0, (to - from - height) / 2);
  for (const block of blocks) {
    block.draw(top);
    top += block.height + gap;
  }
}

const line = (pen: Pen, value: string, height: number, font: string, color: string): Block => ({
  height,
  draw: top => pen.text(value, WIDTH / 2, top + height / 2, font, color),
});

/** La barre d'un morceau, comme sur l'accueil : verte, rouge, ou moitié-moitié quand seul l'artiste ou le titre est trouvé. */
function resultBar(pen: Pen, result: StoryResult, x: number, y: number, width: number): void {
  const { success, fail } = pen.colors;
  pen.box(x, y, width, 10, 5, result === 'none' ? fail : success);
  if (result !== 'one') return;
  pen.ctx.save();
  pen.ctx.beginPath();
  pen.ctx.rect(x + width / 2, y, width / 2, 10);
  pen.ctx.clip();
  pen.box(x, y, width, 10, 5, fail);
  pen.ctx.restore();
}

/** « Le score » : le score, sa place parmi les scores du jour, et une barre par morceau. */
function scoreImage(pen: Pen, data: StoryData, texts: StoryTexts): void {
  const { colors } = pen;
  const ranked = data.bars.length > 0;
  const size = ranked ? 92 : 120;
  const blocks: Block[] = [
    line(pen, texts.myScore, 22, inter(17), colors.muted),
    line(pen, texts.score, size * 0.9, archivo(size), colors.player),
  ];
  if (ranked) {
    const chart = 130;
    blocks.push({
      height: chart,
      draw: top => {
        const step = (INNER + 5) / data.bars.length;
        data.bars.forEach((bar, i) => {
          const height = Math.max(5, bar.height * chart);
          pen.box(SIDE + i * step, top + chart - height, step - 5, height, 5,
            bar.own ? colors.player : colors.others, bar.own ? { glow: 14 } : { alpha: 0.75 });
        });
      },
    });
  }
  if (texts.better !== null) {
    const better = texts.better;
    const highlight = texts.betterHighlight ?? '';
    blocks.push({
      height: 66,
      draw: top => {
        pen.highlighted(better, highlight, top + 17, poppins(26, 800), colors.hi, colors.player);
        pen.text(texts.betterPlayers, WIDTH / 2, top + 50, poppins(26, 800), colors.hi);
      },
    });
  }
  blocks.push({
    height: 10,
    draw: top => {
      const width = Math.min(40, (INNER - 8 * (data.tracks.length - 1)) / data.tracks.length);
      let x = (WIDTH - width * data.tracks.length - 8 * (data.tracks.length - 1)) / 2;
      for (const track of data.tracks) {
        resultBar(pen, track.result, x, top, width);
        x += width + 8;
      }
    },
  });
  stack(blocks, ranked ? 22 : 34);
}

/** La durée d'un morceau trouvé, ou « raté ». */
function ownTime(pen: Pen, track: StoryTrack, texts: StoryTexts, x: number, y: number, color: string): void {
  if (track.result === 'none') pen.text(texts.missed, x, y, poppins(16, 800), pen.colors.fail, 'center', 62);
  else pen.text(texts.seconds(track.listenedSeconds), x, y, mono(16), color, 'center', 62);
}

/** « Le défi » : les morceaux cachés, leur année, ce que le joueur a fait et la colonne laissée à qui regarde. */
function challengeImage(pen: Pen, data: StoryData, texts: StoryTexts): void {
  const { colors } = pen;
  const row = Math.min(54, 270 / data.tracks.length);
  const disc = Math.min(44, row - 10);
  const meX = WIDTH - SIDE - 88;
  const youX = WIDTH - SIDE - 24;
  stack([
    line(pen, texts.challengeTitle, 40, poppins(31, 800), colors.hi),
    line(pen, texts.challengeSubtitle, 20, inter(15), colors.muted),
    {
      height: 24 + row * data.tracks.length,
      draw: top => {
        pen.text(texts.me, meX, top + 10, poppins(15), colors.player);
        pen.text(texts.you, youX, top + 10, poppins(15), colors.others);
        data.tracks.forEach((track, i) => {
          const y = top + 24 + row * i + row / 2;
          pen.mystery(SIDE + disc / 2, y, disc);
          const label = track.releaseYear === null ? texts.trackNumber(i + 1) : String(track.releaseYear);
          pen.text(label, SIDE + disc + 14, y, poppins(19), colors.hi, 'left', 130);
          ownTime(pen, track, texts, meX, y, colors.player);
          pen.text('?', youX, y, poppins(22, 800), colors.others);
        });
      },
    },
  ], 16);
}

/** Des hauteurs de barres fixes : la forme d'onde est un dessin, jamais celle d'un extrait. */
const WAVE = [6, 12, 8, 16, 10, 19, 13, 7, 15, 9, 17, 11];
const WAVE_BARS = 40;
/** La largeur d'une forme d'onde pleine, en secondes : au-delà, elle est toute allumée. */
const WAVE_SECONDS = 10;

/** « Les secondes » : la musique écoutée en tout, puis pour chaque morceau. */
function secondsImage(pen: Pen, data: StoryData, texts: StoryTexts): void {
  const { colors } = pen;
  const row = Math.min(38, 190 / data.tracks.length);
  const width = INNER - 62;
  const step = width / WAVE_BARS;
  stack([
    line(pen, texts.total, 80, archivo(88), colors.sound),
    line(pen, texts.ofMusic, 26, poppins(22, 800), colors.hi),
    line(pen, texts.recognised, 28, poppins(20, 800), colors.hi),
    {
      height: row * data.tracks.length + 14,
      draw: top => {
        data.tracks.forEach((track, i) => {
          const y = top + 14 + row * i + row / 2;
          const lit = track.result === 'none' ? 0 : Math.max(2, Math.round((WAVE_BARS * track.listenedSeconds) / WAVE_SECONDS));
          for (let k = 0; k < WAVE_BARS; k++) {
            const height = Math.min(WAVE[(k + i * 3) % WAVE.length] + 4, row - 6);
            const on = k < lit;
            pen.box(SIDE + k * step, y - height / 2, step - 2, height, 2, on ? colors.sound : colors.hi, on ? { glow: 4 } : { alpha: 0.14 });
          }
          ownTime(pen, track, texts, WIDTH - SIDE - 24, y, colors.sound);
        });
      },
    },
    line(pen, texts.andYou, 34, poppins(28, 800), colors.hi),
  ], 8);
}

const DRAWINGS: Record<StoryVariant, (pen: Pen, data: StoryData, texts: StoryTexts) => void> = {
  score: scoreImage,
  challenge: challengeImage,
  seconds: secondsImage,
};

/**
 * Une image de story en PNG, fabriquée dans le téléphone : rien n'est envoyé ni gardé. Ni titre, ni artiste, ni pochette (pièges 31 et 47),
 * ni nombre de joueurs.
 */
export async function renderStoryImage(variant: StoryVariant, data: StoryData, texts: StoryTexts): Promise<Blob> {
  // Une police pas encore chargée laisserait le canvas dessiner avec celle du système ; son échec ne doit pas priver de l'image.
  await Promise.allSettled(FONTS.map(font => document.fonts.load(font)));
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH * SCALE;
  canvas.height = HEIGHT * SCALE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas 2d indisponible');
  ctx.scale(SCALE, SCALE);
  const pen = new Pen(ctx, palette());
  background(pen);
  header(pen, texts);
  DRAWINGS[variant](pen, data, texts);
  return new Promise((resolve, reject) => canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('image vide'))), 'image/png'));
}
