import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { IMAGE_SIZE, PREVIEWS, withPreview } from './share-previews.mjs';

const index = readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');
const count = (page, text) => page.split(text).length - 1;

test("chaque aperçu remplace le titre et la description d'Open Graph et de X", () => {
  for (const preview of PREVIEWS) {
    const page = withPreview(index, preview);
    for (const [selector, content] of [
      ['property="og:title"', preview.title],
      ['name="twitter:title"', preview.title],
      ['property="og:description"', preview.description],
      ['name="twitter:description"', preview.description],
      ['name="twitter:card"', 'summary'],
    ]) {
      assert.ok(page.includes(`<meta ${selector} content="${content}">`), `${preview.file} ${selector}`);
      assert.equal(count(page, `<meta ${selector} `), 1, `${preview.file} ${selector}`);
    }
  }
});

test("le défi du jour n'a pas d'image, le groupe et la playlist ont chacun leur petite image carrée", () => {
  for (const preview of PREVIEWS) {
    const page = withPreview(index, preview);
    if (preview.file === 'share-daily.html') {
      assert.ok(!page.includes('og:image') && !page.includes('twitter:image'));
      continue;
    }
    assert.ok(page.includes(`<meta property="og:image" content="https://inseconds.cc${preview.image.path}">`));
    assert.ok(page.includes(`<meta name="twitter:image" content="https://inseconds.cc${preview.image.path}">`));
    assert.ok(!page.includes('og-image.jpg'));
  }
  // Largeur et hauteur lues dans l'en-tête des PNG : elles doivent suivre les balises.
  for (const file of ['group.png', 'playlist.png']) {
    const png = readFileSync(new URL(`../public/share/${file}`, import.meta.url));
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [IMAGE_SIZE, IMAGE_SIZE], file);
  }
});

test("le staging sert ses propres images", () => {
  const group = PREVIEWS.find((preview) => preview.file === 'share-group.html');
  assert.ok(withPreview(index, group, 'https://dev.inseconds.cc').includes('content="https://dev.inseconds.cc/share/group.png"'));
});

test('le groupe et la playlist demandent leur titre à nginx, avec le titre fixe en secours', () => {
  for (const preview of PREVIEWS) {
    const page = withPreview(index, preview);
    assert.equal(page.includes('<!--#'), !!preview.titleFrom, preview.file);
    if (preview.titleFrom) assert.ok(page.includes(`<!--# include virtual="${preview.titleFrom}" stub="title" -->`));
  }
});

test("la page commune n'a ni og:url ni canonique, qui ramèneraient les liens partagés à l'accueil", () => {
  assert.ok(!index.includes('property="og:url"'));
  assert.ok(!index.includes('rel="canonical"'));
});

test('une balise absente arrête le build', () => {
  assert.throws(() => withPreview('<head></head>', PREVIEWS[0]), /absente/);
});
