import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { LIVE_ANSWERED, players } from '../../data-access/testing/fake-live-api';
import { RecordOutcome } from '../../domain/record-outcome';
import { LiveTripEndComponent } from './live-trip-end.component';

describe('LiveTripEndComponent', () => {
  function render(outcome: RecordOutcome | null, averages: { answer: number | null; wait: number | null }) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(LiveTripEndComponent);
    const [stop] = LIVE_ANSWERED.trip!.stops;
    fixture.componentRef.setInput('trip', {
      ...LIVE_ANSWERED.trip!, completed: true, averageAnswerSeconds: averages.answer, averageWaitSeconds: averages.wait, stops: [stop, { ...stop, stopNumber: 8, score: 0 }],
    });
    fixture.componentRef.setInput('outcome', outcome);
    fixture.componentRef.setInput('maxScore', 1000);
    fixture.componentRef.setInput('companions', outcome ? players('Léa*', 'Tom') : []);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return (id: string) => [...el.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
  }

  it('montre le total, l\'écart au record, une barre par morceau et les temps moyens', () => {
    const q = render({ kind: 'below', gap: 250 }, { answer: 24, wait: 11 });
    expect(q('live-total')[0].textContent).toContain('850');
    expect(q('live-record-outcome')[0].dataset['kind']).toBe('below');
    expect(q('live-bar').map(b => b.lastElementChild!.getAttribute('style'))).toEqual(['height: 56px;', 'height: 3px;']);
    expect(q('live-riders')[0].textContent).toContain('live.riders.playedWith');
    expect(q('live-averages')[0].textContent).toMatch(/24.*11/s);
  });

  it('se passe de record et de temps quand il n\'y en a pas', () => {
    const q = render(null, { answer: null, wait: null });
    expect(q('live-record-outcome')).toHaveLength(0);
    expect(q('live-averages')).toHaveLength(0);
    expect(q('live-riders')).toHaveLength(0);
  });
});
