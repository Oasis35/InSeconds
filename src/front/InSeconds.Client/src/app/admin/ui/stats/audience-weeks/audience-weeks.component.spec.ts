import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { AudienceWeeksComponent } from './audience-weeks.component';

describe('AudienceWeeksComponent', () => {
  it('une ligne par semaine, au premier jour en jj/mm : habitués, autres, nouveaux', () => {
    TestBed.configureTestingModule({ imports: [AudienceWeeksComponent], providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(AudienceWeeksComponent);
    fixture.componentRef.setInput('weeks', [
      { start: '2026-12-08', regulars: 15, others: 9, newcomers: 4 }, { start: '2026-12-15', regulars: 16, others: 8, newcomers: 0 },
    ]);
    fixture.detectChanges();

    const rows = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('[data-testid="bar-chart-table"] tbody tr'));
    expect(rows.map(r => Array.from(r.children).map(c => c.textContent).join(' '))).toEqual(['08/12 15 9 4', '15/12 16 8 0']);
  });
});
