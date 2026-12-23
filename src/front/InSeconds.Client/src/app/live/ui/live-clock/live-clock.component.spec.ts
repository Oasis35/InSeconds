import { TestBed } from '@angular/core/testing';
import { LiveClockComponent } from './live-clock.component';

describe('LiveClockComponent', () => {
  it('montre les secondes arrondies au-dessus et un anneau à la part qui reste', () => {
    const fixture = TestBed.createComponent(LiveClockComponent);
    fixture.componentRef.setInput('seconds', 29.2);
    fixture.componentRef.setInput('total', 60);
    fixture.componentRef.setInput('size', 150);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.textContent?.trim()).toBe('30');
    expect(el.style.width).toBe('150px');
    expect(el.style.background).toContain('conic-gradient');
  });
});
