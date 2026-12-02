import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { DayFunnel } from '../../../domain/day-view';
import { DayFunnelComponent } from './day-funnel.component';

describe('DayFunnelComponent', () => {
  function render(funnel: DayFunnel) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(DayFunnelComponent);
    fixture.componentRef.setInput('funnel', funnel);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const text = (id: string) => element.querySelector(`[data-testid="${id}"]`)?.textContent?.replace(/\s+/g, ' ').trim();
    return { element, text };
  }

  it('les commencées, puis chaque issue avec son nombre, son dénominateur écrit et sa part', () => {
    const { text } = render({ started: 50, steps: [
      { key: 'completed', count: 40, percent: 80 }, { key: 'abandoned', count: 5, percent: 10 }, { key: 'unfinished', count: 5, percent: 10 },
    ] });

    expect(text('funnel-started')).toBe('50');
    expect(text('funnel-completed')).toContain('40');
    expect(text('funnel-completed')).toContain('admin.dashboard.funnel.of');
    expect(text('funnel-completed')).toContain('80 %');
    expect(text('funnel-pending')).toBeUndefined();
  });

  it('sans partie commencée : un message, ni barre ni « 0 % »', () => {
    const { element, text } = render({ started: 0, steps: [{ key: 'completed', count: 0, percent: null }] });

    expect(text('funnel-empty')).toContain('admin.dashboard.funnel.none');
    expect(element.querySelector('[data-testid="funnel-completed"]')).toBeNull();
    expect(element.textContent).not.toContain('0 %');
  });
});
