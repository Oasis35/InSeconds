import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { MemoryStoragePort, StoragePort } from '../../../core/storage/storage.port';
import { flushMicrotasks } from '../../../core/testing/settle';
import { FakeContributionApi, provideFakeContributionApi } from '../../data-access/testing/fake-contribution-api';
import { WelcomeFlow } from '../welcome/welcome.flow';
import { ContributeInviteComponent } from './contribute-invite.component';

describe('ContributeInviteComponent', () => {
  it('nomme ses deux boutons pour un lecteur d\'écran', async () => {
    TestBed.configureTestingModule({
      providers: [provideTranslateService({ fallbackLang: 'fr' }), { provide: StoragePort, useValue: new MemoryStoragePort() }, { provide: WelcomeFlow, useValue: { open: vi.fn() } }],
    });
    TestBed.overrideComponent(ContributeInviteComponent, { set: { providers: provideFakeContributionApi(new FakeContributionApi()) } });
    const fixture = TestBed.createComponent(ContributeInviteComponent);
    fixture.detectChanges();
    await flushMicrotasks();
    fixture.detectChanges();

    const labels = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button'), b => b.getAttribute('aria-label'));
    expect(labels).toEqual(['contribution.invite.propose', 'contribution.invite.hide']);
  });
});
