import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { FoundMark } from '../../domain/live-board';
import { LiveFoundLineComponent } from './live-found-line.component';

const mark = (pseudo: string, more: Partial<FoundMark> = {}): FoundMark => ({ pseudo, friend: false, you: false, more: 0, ...more });

describe('LiveFoundLineComponent', () => {
  it('une colonne par palier, qui y a trouvé, et le nombre au-delà ; les noms sont dits aux lecteurs d\'écran', async () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(LiveFoundLineComponent);
    fixture.componentRef.setInput('steps', [
      { seconds: 0.5, you: true, marks: [mark('', { you: true }), mark('', { more: 6 })] }, { seconds: 1, you: false, marks: [mark('Léa', { friend: true })] }, { seconds: 3, you: false, marks: [] },
    ]);
    fixture.componentRef.setInput('players', 9);
    await fixture.whenStable();
    const steps = [...(fixture.nativeElement as HTMLElement).querySelectorAll('[data-testid="live-found-step"]')];
    expect(steps.map(s => [...s.querySelectorAll('app-live-avatar')].map(a => a.textContent!.trim()))).toEqual([['live.you', '+6'], ['L'], []]);
    expect(steps[1].querySelector('.sr-only')?.textContent).toBe('Léa');
    expect(fixture.nativeElement.querySelector('[data-testid="live-found-count"]').textContent).toContain('live.found.many');
    expect(steps[0].textContent).toContain('live.riders.restMany');

    fixture.componentRef.setInput('steps', [{ seconds: 0.5, you: false, marks: [] }]);
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('[data-testid="live-found-count"]').textContent).toContain('live.found.none');
  });
});
