import fr from '../../../../public/i18n/fr.json';
import en from '../../../../public/i18n/en.json';
import adminFr from '../../../../public/i18n/admin/fr.json';
import adminEn from '../../../../public/i18n/admin/en.json';
import privacyFr from '../../../../public/i18n/privacy/fr.json';
import privacyEn from '../../../../public/i18n/privacy/en.json';
import { ERROR_MESSAGE_KEYS, UNKNOWN_ERROR_MESSAGE_KEY } from '../errors/error-messages';

/**
 * Traductions rangées par domaine : chaque clé de premier niveau est un
 * domaine connu, et FR/EN ont exactement les mêmes clés. Un domaine qui ajoute ses traductions
 * s'ajoute à `DOMAINS`. Les textes de l'admin et de la page de confidentialité sont dans leurs fichiers à part, chargés avec leur écran.
 */
const DOMAINS = ['common', 'errors', 'shell', 'ui', 'gameplay', 'daily', 'social', 'account', 'admin', 'contribution', 'playlists', 'live', 'legal', 'privacy', 'settings'];

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ''): Map<string, string> {
  const keys = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') keys.set(path, value);
    else flatten(value, path).forEach((v, k) => keys.set(k, v));
  }
  return keys;
}

describe('traductions', () => {
  const files = (common: Tree, admin: Tree, privacy: Tree) => [flatten(common), flatten(admin), flatten(privacy)];
  const frFiles = files(fr as Tree, adminFr as Tree, privacyFr as Tree);
  const frKeys = new Map(frFiles.flatMap(f => [...f]));
  const enKeys = new Map(files(en as Tree, adminEn as Tree, privacyEn as Tree).flatMap(f => [...f]));

  it('ont les mêmes clés en français et en anglais', () => {
    expect([...enKeys.keys()].filter(k => !frKeys.has(k)), 'clés absentes de fr.json').toEqual([]);
    expect([...frKeys.keys()].filter(k => !enKeys.has(k)), 'clés absentes de en.json').toEqual([]);
  });

  it('ne contiennent aucun texte vide', () => {
    const empty = [...frKeys, ...enKeys].filter(([, value]) => value.trim() === '').map(([key]) => key);
    expect(empty).toEqual([]);
  });

  it('sont rangées par domaine', () => {
    for (const translations of [fr, en, adminFr, adminEn, privacyFr, privacyEn]) {
      expect(Object.keys(translations).filter(key => !DOMAINS.includes(key))).toEqual([]);
    }
  });

  it('ne sont écrites que dans un fichier : les textes de l\'admin et de la confidentialité ne pèsent pas sur les autres écrans', () => {
    const count = frFiles.reduce((total, file) => total + file.size, 0);
    expect(frKeys.size).toBe(count);
    expect(Object.keys(fr)).not.toContain('admin');
    expect(Object.keys(fr)).not.toContain('settings');
    expect(Object.keys(fr.privacy)).toEqual(['title', 'metaDescription']);
  });

  it('couvrent chaque message de la table des erreurs, dans les deux langues', () => {
    const keys = [...Object.values(ERROR_MESSAGE_KEYS), UNKNOWN_ERROR_MESSAGE_KEY];
    expect(keys.filter(key => !frKeys.has(key) || !enKeys.has(key))).toEqual([]);
  });
});
