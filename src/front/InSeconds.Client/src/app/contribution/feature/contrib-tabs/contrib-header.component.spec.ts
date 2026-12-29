import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { FakeContributionApi, provideFakeContributionApi } from '../../data-access/testing/fake-contribution-api';
import { ContribHeaderComponent } from './contrib-header.component';

describe('ContribHeaderComponent', () => {
  it('porte la marque et les deux onglets de l\'espace contributeur', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideTranslateService({ fallbackLang: 'fr' }), provideFakeContributionApi(new FakeContributionApi())] });
    const fixture = TestBed.createComponent(ContribHeaderComponent);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('app-brand')).not.toBeNull();
    expect(el.querySelector('[data-testid="tab-proposer"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="tab-voter"]')).not.toBeNull();
  });
});
