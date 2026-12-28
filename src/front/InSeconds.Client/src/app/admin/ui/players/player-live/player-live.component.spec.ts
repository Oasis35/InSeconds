import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { PlayerLive } from '../../../domain/player-modes';
import { PlayerLiveComponent } from './player-live.component';

describe('PlayerLiveComponent', () => {
  function render(live: PlayerLive | null): HTMLElement {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(PlayerLiveComponent);
    fixture.componentRef.setInput('live', live);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const live: PlayerLive = {
    games: 2, record: 900, activeDays: 1, stopsPerGame: 5,
    recent: [{ startedAt: '2026-12-26T12:00:00Z', score: 1420, stops: 5 }, { startedAt: '2026-12-25T12:00:00Z', score: 120, stops: 2 }],
  };

  it('ses parties, et les morceaux de celle qui n\'est pas allée au bout', () => {
    const rows = render(live).querySelectorAll('[data-testid="player-live-game"]');
    expect(rows[0].textContent).toContain('26/12');
    expect(rows[0].textContent).toMatch(/1.420/);
    expect(rows[0].textContent).not.toContain('admin.players.live.stops');
    expect(rows[1].textContent).toContain('admin.players.live.stops');
  });

  it('sans partie récente, le dit', () => {
    expect(render({ ...live, recent: [] }).querySelector('[data-testid="player-live-empty"]')).not.toBeNull();
  });

  it('rien avant la lecture', () => {
    expect(render(null).textContent?.trim()).toBe('');
  });
});
