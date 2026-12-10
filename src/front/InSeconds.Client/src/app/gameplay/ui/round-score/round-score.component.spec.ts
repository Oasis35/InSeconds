import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { RoundScoreComponent } from './round-score.component';

describe('RoundScoreComponent', () => {
  it('montre les points du morceau', () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(RoundScoreComponent);
    fixture.componentRef.setInput('score', 0);
    fixture.componentRef.setInput('breakdown', null);
    fixture.componentRef.setInput('lang', 'fr');
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="round-score"]')?.textContent).toContain('+');
  });
});
