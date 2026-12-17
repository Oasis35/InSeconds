import { TestBed } from '@angular/core/testing';
import { SnowfallComponent } from './snowfall.component';

describe('SnowfallComponent', () => {
  it('pose une trentaine de flocons, sans prendre les clics', () => {
    const fixture = TestBed.createComponent(SnowfallComponent);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelectorAll('.flake')).toHaveLength(30);
    expect(host.getAttribute('aria-hidden')).toBe('true');
    expect(host.className).toContain('pointer-events-none');
  });
});
