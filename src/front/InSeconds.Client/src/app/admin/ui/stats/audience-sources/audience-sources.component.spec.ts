import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { AudienceSource } from '../../../domain/stats';
import { AudienceSourcesComponent } from './audience-sources.component';

describe('AudienceSourcesComponent', () => {
  function render(sources: readonly AudienceSource[], showDay7 = true, everyArrival = true) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [AudienceSourcesComponent], providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(AudienceSourcesComponent);
    fixture.componentRef.setInput('sources', sources);
    fixture.componentRef.setInput('showDay7', showDay7);
    fixture.componentRef.setInput('everyArrival', everyArrival);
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

  it('sans la colonne « une semaine après » quand elle ne peut rien dire', () => {
    const element = render([{ key: 'direct', arrived: 3, day1Eligible: 2, day1Returned: 1, day7Eligible: 0, day7Returned: 0 }], false);

    expect(element.querySelector('[data-testid="source-row"]')!.children).toHaveLength(3);
    expect(element.textContent).not.toContain('admin.audience.colDay7');
  });

  it('sans arrivé : un message, pas un tableau vide', () => {
    const element = render([]);

    expect(element.querySelector('table')).toBeNull();
    expect(element.querySelector('[data-testid="sources-empty"]')!.textContent).toBe('admin.audience.noArrival');
    expect(render([], true, false).querySelector('[data-testid="sources-empty"]')!.textContent).toBe('admin.audience.noArrivalMode');
  });
});
