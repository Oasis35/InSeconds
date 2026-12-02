import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { PoolSummaryComponent } from './pool-summary.component';

describe('PoolSummaryComponent', () => {
  function render() {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(PoolSummaryComponent);
    fixture.componentRef.setInput('headcounts', { total: 412, playable: 390, drawableTomorrow: 370 });
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('donne les jouables et les tirables demain', () => {
    const element = render();

    expect(element.querySelector('[data-testid="summary-playable"]')?.textContent?.trim()).toBe('390');
    expect(element.querySelector('[data-testid="summary-drawable"]')?.textContent?.trim()).toBe('370');
  });

  it('définit chacun des deux mots, une fois', () => {
    const text = render().textContent ?? '';

    expect(text).toContain('admin.pool.summary.playableDefinition');
    expect(text).toContain('admin.pool.summary.drawableDefinition');
  });
});
