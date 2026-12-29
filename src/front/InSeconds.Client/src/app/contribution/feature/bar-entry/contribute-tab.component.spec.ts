import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { Router } from '@angular/router';
import { MemoryStoragePort, StoragePort } from '../../../core/storage/storage.port';
import { flushMicrotasks } from '../../../core/testing/settle';
import { ContributionWelcomeService } from '../../data-access/contribution-welcome.service';
import { FakeContributionApi, apiProblem, provideFakeContributionApi } from '../../data-access/testing/fake-contribution-api';
import { WelcomeFlow } from '../welcome/welcome.flow';
import { ContributeTabComponent } from './contribute-tab.component';

describe('ContributeTabComponent', () => {
  let api: FakeContributionApi;

  let open: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    api = new FakeContributionApi();
    open = vi.fn();
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: '**', children: [] }]), provideTranslateService({ fallbackLang: 'fr' }), { provide: StoragePort, useValue: new MemoryStoragePort() }, { provide: WelcomeFlow, useValue: { open } }],
    });
    TestBed.overrideComponent(ContributeTabComponent, { set: { providers: provideFakeContributionApi(api) } });
  });

  async function render() {
    const fixture = TestBed.createComponent(ContributeTabComponent);
    fixture.detectChanges();
    await flushMicrotasks();
    fixture.detectChanges();
    return fixture;
  }

  it('mène à /contribuer, son libellé écrit sous l\'icône', async () => {
    const fixture = await render();

    const link = (fixture.nativeElement as HTMLElement).querySelector('a')!;
    expect(link.getAttribute('href')).toBe('/contribuer');
    expect(link.textContent).toContain('contribution.tab');
    expect(link.querySelector('svg')).not.toBeNull();
    expect(link.getAttribute('aria-current')).toBeNull();
  });

  it('s\'allume sur l\'espace contributeur, paramètres compris', async () => {
    const fixture = await render();
    const link = (fixture.nativeElement as HTMLElement).querySelector('a')!;
    const router = TestBed.inject(Router);

    await router.navigateByUrl('/contribuer/voter?x=1');
    fixture.detectChanges();
    expect(link.getAttribute('aria-current')).toBe('page');
    expect(link.classList).toContain('bar-tab--active');

    await router.navigateByUrl('/');
    fixture.detectChanges();
    expect(link.getAttribute('aria-current')).toBeNull();
    expect(link.classList).not.toContain('bar-tab--active');
  });

  it('montre le nombre de morceaux à voter dans une pastille', async () => {
    const fixture = await render();

    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="tab-contribute-count"]')?.textContent?.trim()).toBe('3');
  });

  it('n\'a pas de pastille quand rien n\'est à voter ou que la lecture échoue', async () => {
    api.votes = [];
    expect((await render()).nativeElement.querySelector('[data-testid="tab-contribute-count"]')).toBeNull();
  });

  it('un échec de lecture du nombre ne casse pas l\'onglet', async () => {
    api.listError = apiProblem(500, 'common.internal_error');
    const fixture = await render();

    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="tab-contribute"]')).not.toBeNull();
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="tab-contribute-count"]')).toBeNull();
  });

  async function click() {
    const fixture = await render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    (fixture.nativeElement as HTMLElement).querySelector('a')!.click();
    await flushMicrotasks();
    return navigate;
  }

  it('au premier toucher, montre la popup de bienvenue au lieu de naviguer', async () => {
    const navigate = await click();

    expect(open).toHaveBeenCalledTimes(1);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('une fois la popup vue, mène droit à l\'écran', async () => {
    TestBed.inject(ContributionWelcomeService).markWelcomeSeen();
    const navigate = await click();

    expect(open).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('/contribuer');
  });

  it('propositions fermées : pas de popup qui invite à proposer', async () => {
    api.proposalsOpenValue = false;
    const navigate = await click();

    expect(open).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('/contribuer');
  });

  it('deux touchers avant la réponse du statut n\'ouvrent qu\'une popup', async () => {
    let answer!: (open: boolean) => void;
    api.proposalsOpen = () => new Promise<boolean>(resolve => (answer = resolve));
    const fixture = await render();
    const link = (fixture.nativeElement as HTMLElement).querySelector('a')!;

    link.click();
    link.click();
    answer(true);
    await flushMicrotasks();

    expect(open).toHaveBeenCalledTimes(1);
  });
});
