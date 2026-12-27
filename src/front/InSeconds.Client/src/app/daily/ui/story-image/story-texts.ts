import { formatGameDate } from '../../domain/archive';
import { StoryData } from '../../domain/story';

/** `TranslateService.instant`, passé par l'appelant. */
export type Translate = (key: string, params?: Record<string, string | number>) => string;

/** Les mots des trois images, déjà dans la langue de l'interface. */
export interface StoryTexts {
  readonly date: string;
  readonly score: string;
  readonly myScore: string;
  readonly better: string | null;
  readonly betterPlayers: string;
  readonly challengeTitle: string;
  readonly challengeSubtitle: string;
  readonly me: string;
  readonly you: string;
  readonly missed: string;
  readonly trackNumber: (position: number) => string;
  readonly total: string;
  readonly ofMusic: string;
  readonly recognised: string;
  readonly andYou: string;
  readonly seconds: (value: number) => string;
  /** La part « 78 % » de `better`, mise en couleur. */
  readonly betterHighlight: string | null;
}

function dateText(gameDay: string, lang: string): string {
  const text = formatGameDate(gameDay, lang === 'en' ? 'en' : 'fr', 'dayMonth');
  // Intl écrit « 1 janvier » ; le français dit « 1er ».
  return lang === 'fr' ? text.replace(/^1 /, '1er ') : text;
}

/** « Aucun tube », « 1 tube » ou « n tubes ». */
function recognisedKey(count: number): string {
  if (count === 0) return 'recognisedNone';
  return count === 1 ? 'recognisedOne' : 'recognisedMany';
}

export function storyTexts(
  data: StoryData, lang: string, translate: Translate, formatSeconds: (seconds: number, lang: string) => string,
): StoryTexts {
  const t = (key: string, params?: Record<string, string | number>) => translate(`daily.story.${key}`, params);
  const total = data.tracks.length;
  const percent = data.betterThanPercent === null ? null : new Intl.NumberFormat(lang, { style: 'percent' }).format(data.betterThanPercent / 100);
  return {
    date: t('date', { date: dateText(data.gameDay, lang) }),
    score: new Intl.NumberFormat(lang).format(data.score),
    myScore: t('myScore'),
    better: percent === null ? null : t('better', { percent }),
    betterHighlight: percent,
    betterPlayers: t('betterPlayers'),
    challengeTitle: t('challengeTitle'),
    challengeSubtitle: t('challengeSubtitle', { count: total }),
    me: t('me'),
    you: t('you'),
    missed: t('missed'),
    trackNumber: position => t('trackNumber', { position }),
    total: formatSeconds(data.listenedSeconds, lang),
    ofMusic: t('ofMusic'),
    recognised: t(recognisedKey(data.recognised), { count: data.recognised, total }),
    andYou: t('andYou'),
    seconds: value => formatSeconds(value, lang),
  };
}
