import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { FakeContributionApi, provideFakeContributionApi } from '../../data-access/testing/fake-contribution-api';
import { VoteCountService } from '../../data-access/vote-count.service';
import { ContribTabsComponent } from './contrib-tabs.component';

describe('ContribTabsComponent', () => {
  function render(api: FakeContributionApi = Object.assign(new FakeContributionApi(), { votes: [] })) {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideTranslateService({ fallbackLang: 'fr' }), provideFakeContributionApi(api)] });
    const fixture = TestBed.createComponent(ContribTabsComponent);
    fixture.detectChanges();
    return fixture;
  }
  const q = (fixture: ReturnType<typeof render>, id: string) => (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${id}"]`);

  it('mène à Proposer et à À voter', () => {
    const fixture = render();

    expect(q(fixture, 'tab-proposer')!.getAttribute('href')).toBe('/contribuer');
    expect(q(fixture, 'tab-voter')!.getAttribute('href')).toBe('/contribuer/voter');
  });

  it('la pastille montre le nombre à voter et disparaît à zéro', () => {
    const fixture = render();
    expect(q(fixture, 'tab-voter-count')).toBeNull();

    TestBed.inject(VoteCountService).set(3);
    fixture.detectChanges();
    expect(q(fixture, 'tab-voter-count')!.textContent?.trim()).toBe('3');

    TestBed.inject(VoteCountService).set(0);
    fixture.detectChanges();
    expect(q(fixture, 'tab-voter-count')).toBeNull();
  });

  it('lit le nombre à voter en arrivant, et garde ce qu\'il a si la lecture échoue', async () => {
    const fixture = render(new FakeContributionApi());
    await fixture.whenStable();
    fixture.detectChanges();
    expect(q(fixture, 'tab-voter-count')!.textContent?.trim()).toBe('3');

    TestBed.resetTestingModule();
    const failing = render(Object.assign(new FakeContributionApi(), { listError: new Error('réseau') }));
    await failing.whenStable();
    expect(q(failing, 'tab-voter-count')).toBeNull();
  });
});
