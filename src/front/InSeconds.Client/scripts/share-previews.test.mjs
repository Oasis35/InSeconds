import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { PREVIEWS, withPreview } from './share-previews.mjs';

const index = readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');

test("chaque aperçu remplace le titre et la description d'Open Graph et de X", () => {
  for (const preview of PREVIEWS) {
    const page = withPreview(index, preview);
    for (const selector of ['property="og:title"', 'name="twitter:title"'])
      assert.ok(page.includes(`<meta ${selector} content="${preview.title}">`));
    for (const selector of ['property="og:description"', 'name="twitter:description"'])
      assert.ok(page.includes(`<meta ${selector} content="${preview.description}">`));
  }
});

test("l'aperçu du défi du jour n'a pas d'image, les autres la gardent", () => {
  for (const preview of PREVIEWS) {
    const page = withPreview(index, preview);
    const withImage = preview.file !== 'share-daily.html';
    assert.equal(page.includes('og:image'), withImage, preview.file);
    assert.equal(page.includes('twitter:image'), withImage, preview.file);
    assert.ok(page.includes(`<meta name="twitter:card" content="${withImage ? 'summary_large_image' : 'summary'}">`));
  }
});

test("la page commune n'a ni og:url ni canonique, qui ramèneraient les liens partagés à l'accueil", () => {
  assert.ok(!index.includes('property="og:url"'));
  assert.ok(!index.includes('rel="canonical"'));
});

test('une balise absente arrête le build', () => {
  assert.throws(() => withPreview('<head></head>', PREVIEWS[0]), /absente/);
});
