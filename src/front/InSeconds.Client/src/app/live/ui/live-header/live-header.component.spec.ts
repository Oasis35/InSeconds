import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { LiveHeaderComponent } from './live-header.component';

describe('LiveHeaderComponent', () => {
  function render(remaining: number | null) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(LiveHeaderComponent);
    fixture.componentRef.setInput('position', 2);
    fixture.componentRef.setInput('length', 5);
    fixture.componentRef.setInput('total', 850);
    fixture.componentRef.setInput('remaining', remaining);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('dit la place dans le trajet et le temps qui reste', () => {
    const el = render(29);
    const progress = el.querySelector<HTMLElement>('[data-testid="live-progress"]')!;
    expect(progress.dataset['current']).toBe('2');
    expect(progress.textContent).toContain('live.trackOf');
    expect(el.querySelector('[data-testid="live-clock"]')?.textContent).toContain('29');
  });

  it('cache le chrono une fois répondu', () => {
    expect(render(null).querySelector('[data-testid="live-clock"]')).toBeNull();
  });
});
