import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { AudienceSource } from '../../../domain/stats';
import { AudienceSourcesComponent } from './audience-sources.component';

describe('AudienceSourcesComponent', () => {
  function render(sources: readonly AudienceSource[]) {
    TestBed.configureTestingModule({ imports: [AudienceSourcesComponent], providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(AudienceSourcesComponent);
    fixture.componentRef.setInput('sources', sources);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('en personnes, « - » quand personne n\'a encore eu le temps de revenir', () => {
    const element = render([
      { key: 'search', arrived: 13, day1Eligible: 12, day1Returned: 2, day7Eligible: 9, day7Returned: 0 },
      { key: 'unknown', arrived: 2, day1Eligible: 1, day1Returned: 1, day7Eligible: 0, day7Returned: 0 },
    ]);

    const rows = Array.from(element.querySelectorAll('[data-testid="source-row"]'));
    expect(rows.map(r => Array.from(r.children).map(c => c.textContent).join(' '))).toEqual(['admin.sources.search 13 2 0', 'admin.sources.unknown 2 1 -']);
    expect(element.textContent).not.toContain('%');
  });

  it('sans arrivé : un message, pas un tableau vide', () => {
    const element = render([]);

    expect(element.querySelector('table')).toBeNull();
    expect(element.querySelector('[data-testid="sources-empty"]')).not.toBeNull();
  });
});
