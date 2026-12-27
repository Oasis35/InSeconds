import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { SessionStore } from '../../../core/session/session.store';
import { HOME_ENTRY_PLACEMENT, HomeEntryPlacement } from '../../../core/shell/home-mode-entries/home-mode-entries';
import { MemoryStoragePort, StoragePort } from '../../../core/storage/storage.port';
import { flushMicrotasks } from '../../../core/testing/settle';
import { ContributionWelcomeService } from '../../data-access/contribution-welcome.service';
import { ContributionApi } from '../../data-access/contribution.api';
import { FakeContributionApi, apiProblem } from '../../data-access/testing/fake-contribution-api';
import { WelcomeFlow } from '../welcome/welcome.flow';
import { ContributeHomeEntryComponent } from './contribute-home-entry.component';
import { ContributeInviteComponent } from './contribute-invite.component';

const CONTRIBUTOR = { id: '1', pseudo: 'Camille', email: 'c@example.com', isGuest: false, isAdmin: false, permissions: ['catalogue.contribute'] };

describe('ContributeHomeEntryComponent', () => {
  let api: FakeContributionApi;
  let open: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    api = new FakeContributionApi();
    open = vi.fn();
  });

  async function render(placement: HomeEntryPlacement = 'rest', player = CONTRIBUTOR) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideTranslateService({ fallbackLang: 'fr' }),
        { provide: StoragePort, useValue: new MemoryStoragePort() },
        { provide: HOME_ENTRY_PLACEMENT, useValue: placement },
        { provide: WelcomeFlow, useValue: { open } },
      ],
    });
    TestBed.overrideComponent(ContributeInviteComponent, { set: { providers: [{ provide: ContributionApi, useFactory: () => api }] } });
    TestBed.inject(SessionStore).signedIn(player);
    const fixture = TestBed.createComponent(ContributeHomeEntryComponent);
    fixture.detectChanges();
    // Le bloc est différé : le temps qu'il se charge, puis qu'il lise le statut.
    await fixture.whenStable();
    await flushMicrotasks();
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const find = (id: string) => element.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`);
    return { fixture, find };
  }

  it('invite un contributeur une fois le défi fait, et son « + » ouvre la popup', async () => {
    const { find } = await render();

    expect(find('contribute-invite')).not.toBeNull();
    find('contribute-invite-open')!.click();
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('la croix masque le bloc et le retient', async () => {
    const { fixture, find } = await render();

    find('contribute-invite-hide')!.click();
    fixture.detectChanges();

    expect(find('contribute-invite')).toBeNull();
    expect(TestBed.inject(ContributionWelcomeService).inviteHidden()).toBe(true);
  });

  it('disparaît dès que la popup a été vue ailleurs', async () => {
    const { fixture, find } = await render();

    TestBed.inject(ContributionWelcomeService).markWelcomeSeen();
    fixture.detectChanges();

    expect(find('contribute-invite')).toBeNull();
  });

  it('ne montre rien tant que le défi reste à faire', async () => {
    expect((await render('all')).find('contribute-invite')).toBeNull();
    expect(api.calls).toEqual([]);
  });

  it('ne montre rien à un compte sans le droit, et ne demande rien à l\'API', async () => {
    expect((await render('rest', { ...CONTRIBUTOR, permissions: [] })).find('contribute-invite')).toBeNull();
    expect(api.calls).toEqual([]);
  });

  it('ne montre rien quand les propositions sont fermées', async () => {
    api.proposalsOpenValue = false;
    expect((await render()).find('contribute-invite')).toBeNull();
  });

  it('ne montre rien quand la lecture échoue', async () => {
    api.statusError = apiProblem(500, 'common.internal_error');
    expect((await render()).find('contribute-invite')).toBeNull();
  });
});
