import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslateService, provideTranslateService } from '@ngx-translate/core';
import fr from '../../../../../public/i18n/fr.json';
import { fakePlayersApi, providePlayersApiFake } from '../../../account/data-access/testing/fake-players-api';
import { settle } from '../../../account/feature/testing/dom';
import { VersionService } from '../../version/version.service';
import { EXAMPLE_SCALE, FACT_KEYS, HowItWorksPage } from './how-it-works.page';

describe('HowItWorksPage', () => {
  async function render() {
    const version = { allowReload: vi.fn() };
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideTranslateService(), providePlayersApiFake(fakePlayersApi()), { provide: VersionService, useValue: version }],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('fr', fr);
    translate.use('fr');
    const fixture = TestBed.createComponent(HowItWorksPage);
    await settle(fixture);
    return { element: fixture.nativeElement as HTMLElement, version };
  }

  it('le titre est l\'unique h1, avec le texte des traductions', async () => {
    const { element } = await render();

    expect(element.querySelectorAll('h1')).toHaveLength(1);
    expect(element.querySelector('h1')!.textContent!.trim()).toBe(fr.shell.howItWorks.title);
  });

  it('aucune clé brute à l\'écran', async () => {
    expect((await render()).element.textContent).not.toMatch(/\bshell\.howItWorks\b/);
  });

  it('le barème montre un palier par durée, et un seul (celui de l\'exemple) est en relief', async () => {
    const { element } = await render();
    const bars = element.querySelectorAll('[data-testid="how-it-works-scale"] [style*="height"]');

    expect(element.querySelectorAll('[data-testid="how-it-works-scale"] > div')).toHaveLength(EXAMPLE_SCALE.length);
    expect(bars.length).toBeGreaterThan(0);
    expect(element.querySelectorAll('[data-example]')).toHaveLength(1);
  });

  it('le barème est aussi une liste pour les lecteurs d\'écran, le dessin étant masqué', async () => {
    const { element } = await render();

    expect(element.querySelector('[data-testid="how-it-works-scale"]')!.getAttribute('aria-hidden')).toBe('true');
    expect(element.querySelectorAll('ul.sr-only li')).toHaveLength(EXAMPLE_SCALE.length);
    expect(element.querySelector('ul.sr-only li')!.textContent).toContain('1000');
  });

  it('l\'exemple chiffré donne le palier à 1 s : 850 pts, et 425 pts pour un seul des deux', async () => {
    const { element } = await render();
    const example = element.querySelector('[data-testid="how-it-works-example"]')!.textContent!;

    expect(example).toContain('850 pts');
    expect(example).toContain('425 pts');
  });

  it('une ligne par règle, avec son titre en gras', async () => {
    const { element } = await render();
    const rows = element.querySelectorAll('[data-testid="how-it-works-facts"] li');

    expect(rows).toHaveLength(FACT_KEYS.length);
    expect(rows[0].querySelector('strong')!.textContent).toBe(fr.shell.howItWorks.facts.daily.title);
  });

  it('renvoie au jeu (retour et bouton) et porte la ligne des liens du bas', async () => {
    const { element } = await render();

    expect(element.querySelector('[data-testid="how-it-works-back"]')!.getAttribute('href')).toBe('/');
    expect(element.querySelector('[data-testid="how-it-works-play"]')!.getAttribute('href')).toBe('/');
    expect(element.querySelector('[data-testid="home-legal-line"]')).not.toBeNull();
  });

  it('page de lecture seule : une nouvelle version s\'applique tout de suite', async () => {
    const { version } = await render();

    expect(version.allowReload).toHaveBeenCalledTimes(1);
    const [moment] = version.allowReload.mock.calls[0] as [() => string];
    expect(moment()).toBe('now');
  });
});
