import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { poolTrack } from '../../../domain/testing/pool-track.fixture';
import { PoolStatusComponent } from './pool-status.component';

describe('PoolStatusComponent', () => {
  function statusOf(overrides: Parameters<typeof poolTrack>[0]): string | null {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(PoolStatusComponent);
    fixture.componentRef.setInput('track', poolTrack(overrides));
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).querySelector('[data-testid="pool-status"]')!.getAttribute('data-status');
  }

  it("désactivé d'abord, quel que soit l'usage", () => {
    expect(statusOf({ isDisabled: true, usageCount: 2 })).toBe('disabled');
  });

  it("utilisé dès qu'un mode a joué le morceau, sinon disponible", () => {
    expect(statusOf({ usageCount: 1 })).toBe('used');
    expect(statusOf({})).toBe('available');
  });
});
