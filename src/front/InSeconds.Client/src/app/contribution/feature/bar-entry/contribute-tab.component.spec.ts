import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { Router } from '@angular/router';
import { MemoryStoragePort, StoragePort } from '../../../core/storage/storage.port';
import { flushMicrotasks } from '../../../core/testing/settle';
import { VoteCountService } from '../../data-access/vote-count.service';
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

  it('montre un point, sans nombre, quand des morceaux sont à voter', async () => {
    const element = (await render()).nativeElement as HTMLElement;

    expect(element.querySelector('[data-testid="tab-contribute-dot"]')?.textContent).toBe('');
    expect(element.querySelector('.sr-only')?.textContent).toContain('contribution.tabToVote');
  });

  it('n\'a pas de point quand rien n\'est à voter ou que la lecture échoue', async () => {
    api.votes = [];
    expect((await render()).nativeElement.querySelector('[data-testid="tab-contribute-dot"]')).toBeNull();
  });

  it('un échec de lecture du nombre ne casse pas l\'onglet', async () => {
    api.listError = apiProblem(500, 'common.internal_error');
    const fixture = await render();

    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="tab-contribute"]')).not.toBeNull();
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="tab-contribute-dot"]')).toBeNull();
  });

  it('sur « À voter », ne lit rien et n\'écrase pas le nombre que l\'écran tient, même par une lecture partie avant', async () => {
    let answer!: (count: number) => void;
    api.countVotes = vi.fn(() => new Promise<number>(resolve => (answer = resolve)));
    const count = TestBed.inject(VoteCountService);
    await render();

    await TestBed.inject(Router).navigateByUrl('/contribuer/voter');
    count.set(1);
    answer(3);
    await flushMicrotasks();

    expect(count.toVote()).toBe(1);
    expect(api.countVotes).toHaveBeenCalledTimes(1);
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
