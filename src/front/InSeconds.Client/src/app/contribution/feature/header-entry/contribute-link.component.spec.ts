import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { flushMicrotasks } from '../../../core/testing/settle';
import { FakeContributionApi, apiProblem, provideFakeContributionApi } from '../../data-access/testing/fake-contribution-api';
import { ContributeLinkComponent } from './contribute-link.component';

describe('ContributeLinkComponent', () => {
  let api: FakeContributionApi;

  beforeEach(() => {
    api = new FakeContributionApi();
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideTranslateService({ fallbackLang: 'fr' })] });
    TestBed.overrideComponent(ContributeLinkComponent, { set: { providers: provideFakeContributionApi(api) } });
  });

  async function render() {
    const fixture = TestBed.createComponent(ContributeLinkComponent);
    fixture.detectChanges();
    await flushMicrotasks();
    fixture.detectChanges();
    return fixture;
  }

  it('mène à /contribuer et se nomme « Contribuer » pour les lecteurs d\'écran', async () => {
    const fixture = await render();

    const link = (fixture.nativeElement as HTMLElement).querySelector('a')!;
    expect(link.getAttribute('href')).toBe('/contribuer');
    expect(link.getAttribute('aria-label')).toBe('contribution.header.label');
  });

  it('ne met ni lueur ni dégradé, comme « Admin »', async () => {
    const fixture = await render();

    const style = getComputedStyle((fixture.nativeElement as HTMLElement).querySelector('a')!);
    expect(style.boxShadow).toBe('none');
    expect(style.backgroundImage).toBe('none');
  });

  it('montre le nombre de morceaux à voter dans une pastille', async () => {
    const fixture = await render();

    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="header-contribute-count"]')?.textContent?.trim()).toBe('3');
  });

  it('n\'a pas de pastille quand rien n\'est à voter ou que la lecture échoue', async () => {
    api.votes = [];
    expect((await render()).nativeElement.querySelector('[data-testid="header-contribute-count"]')).toBeNull();
  });

  it('un échec de lecture du nombre ne casse pas le bouton', async () => {
    api.listError = apiProblem(500, 'common.internal_error');
    const fixture = await render();

    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="header-contribute"]')).not.toBeNull();
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="header-contribute-count"]')).toBeNull();
  });
});
