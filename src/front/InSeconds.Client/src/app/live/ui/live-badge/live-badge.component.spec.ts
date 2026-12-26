import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { LiveBadgeComponent } from './live-badge.component';

describe('LiveBadgeComponent', () => {
  it('dit « En direct » en toutes lettres, pas seulement par un point', () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(LiveBadgeComponent);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent?.trim()).toBe('live.badge');
  });
});
