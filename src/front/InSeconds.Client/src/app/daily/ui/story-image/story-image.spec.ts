import { StoryData } from '../../domain/story';
import { renderStoryImage, STORY_VARIANTS, StoryVariant } from './story-image';
import { storyTexts } from './story-texts';

const DATA: StoryData = {
  gameDay: '2027-01-01',
  score: 3240,
  tracks: [
    { result: 'both', listenedSeconds: 0.5, releaseYear: 1983 },
    { result: 'one', listenedSeconds: 1.5, releaseYear: null },
    { result: 'none', listenedSeconds: 10, releaseYear: 2008 },
  ],
  recognised: 2,
  listenedSeconds: 12,
  betterThanPercent: 78,
  bars: [{ height: 0.5, own: false }, { height: 1, own: true }],
};

/** La clé et ses paramètres à la place de la traduction. */
const translate = (key: string, params?: Record<string, string | number>) => [key, ...Object.values(params ?? {})].join(' ');
const texts = (data: StoryData) => storyTexts(data, 'fr', translate, s => `${s} s`);

async function drawn(variant: StoryVariant, data: StoryData): Promise<{ words: string[]; blob: Blob }> {
  const words = vi.spyOn(CanvasRenderingContext2D.prototype, 'fillText');
  const blob = await renderStoryImage(variant, data, texts(data));
  const result = { words: words.mock.calls.map(c => c[0]), blob };
  words.mockRestore();
  return result;
}

describe('images de story', () => {
  it.each(STORY_VARIANTS)('%s : un PNG de 1080 × 1920 signé du site, daté du défi', async variant => {
    const { words, blob } = await drawn(variant, DATA);
    const image = await createImageBitmap(blob);

    expect(blob.type).toBe('image/png');
    expect([image.width, image.height]).toEqual([1080, 1920]);
    expect(words).toContain('inseconds.cc');
    expect(words).toContain('daily.story.date 1er janvier');
  });

  it('le score : le pourcentage quand il y en a un', async () => {
    const ranked = await drawn('score', DATA);
    const alone = await drawn('score', { ...DATA, betterThanPercent: null, bars: [] });

    expect(ranked.words.join('')).toContain('daily.story.better 78');
    expect(ranked.words).toContain('daily.story.betterPlayers');
    expect(alone.words.join('')).not.toContain('daily.story.better');
  });

  it('le défi : l\'année de chaque morceau, son numéro quand elle manque', async () => {
    const { words } = await drawn('challenge', DATA);

    expect(words).toEqual(expect.arrayContaining(['1983', 'daily.story.trackNumber 2', '2008', '0.5 s', 'daily.story.missed']));
    expect(words).not.toContain('10 s');
  });

  it.each([
    [0, 'daily.story.recognisedNone 0 3'],
    [1, 'daily.story.recognisedOne 1 3'],
    [2, 'daily.story.recognisedMany 2 3'],
  ])('les secondes : %i tube reconnu', async (recognised, sentence) => {
    const { words } = await drawn('seconds', { ...DATA, recognised });

    expect(words).toContain(sentence);
    expect(words).toContain('12 s');
  });
});
