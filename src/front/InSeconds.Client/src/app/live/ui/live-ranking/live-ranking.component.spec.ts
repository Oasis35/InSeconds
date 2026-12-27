import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { LIVE_OTHERS, LIVE_REVEAL } from '../../data-access/testing/fake-live-api';
import { LiveOther, ownLine } from '../../domain/live-state';
import { rankTrack } from '../../domain/track-ranking';
import { LiveRankingComponent } from './live-ranking.component';

describe('LiveRankingComponent', () => {
  function render(others: readonly LiveOther[]): HTMLElement {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(LiveRankingComponent);
    fixture.componentRef.setInput('ranking', rankTrack({ ...ownLine(LIVE_REVEAL), reaction: 'love' }, others));
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('une ligne par joueur, par points : sa place, ses points et son écoute ; qui cherche encore ferme la liste, sans place', () => {
    const lines = [...render(LIVE_OTHERS).querySelectorAll<HTMLElement>('li')];
    const text = (li: HTMLElement, id: string) => li.querySelector(`[data-testid="${id}"]`)?.textContent?.replace(/\s/g, '') ?? null;
    expect(lines.map(l => [l.dataset['testid'], l.querySelector('b')?.textContent, l.dataset['outcome'], text(l, 'live-rank'), text(l, 'live-points')])).toEqual([
      ['live-other', 'Tom', 'found', '1', '1000'],
      ['live-you', 'live.you', 'found', '2', '850'],
      ['live-other', 'Léa', 'searching', '', null],
    ]);
    // Sa propre réaction se lit déjà sur le bouton allumé.
    expect(lines.map(l => !!l.querySelector('[data-testid="live-other-reaction"]'))).toEqual([true, false, false]);
  });

  it('à beaucoup, les inconnus du milieu se comptent', () => {
    const others = Array.from({ length: 7 }, (_, i) => ({ ...LIVE_OTHERS[1], pseudo: `J${i}`, score: 1000 - i }));
    const el = render(others);
    expect(el.querySelectorAll('[data-testid="live-other"]')).toHaveLength(4);
    expect(el.querySelector('[data-testid="live-others-hidden"]')?.textContent).toContain('live.others.hidden');
  });
});
