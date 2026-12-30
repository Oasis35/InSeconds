import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { Reacted } from '../../domain/live-state';
import { LiveFeedComponent } from './live-feed.component';

const LEA: Reacted = { pseudo: 'Léa', friend: true, you: false, reaction: 'bravo' };
const TOM: Reacted = { pseudo: 'Tom', friend: false, you: false, reaction: 'hard' };
const YOU: Reacted = { pseudo: '', friend: false, you: true, reaction: 'love' };

describe('LiveFeedComponent', () => {
  function create() {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(LiveFeedComponent);
    const el = fixture.nativeElement as HTMLElement;
    return {
      show: async (reactions: readonly Reacted[], open = true) => {
        fixture.componentRef.setInput('reactions', reactions);
        fixture.componentRef.setInput('open', open);
        await fixture.whenStable();
      },
      lines: () => [...el.querySelectorAll('[data-testid="live-feed-line"] p')].map(p => p.textContent!.trim()),
      past: () => el.querySelector('[data-testid="live-feed-past"]') !== null,
    };
  }

  it('dans l\'ordre où elles arrivent ; qui change d\'avis garde sa ligne', async () => {
    const { show, lines } = create();
    await show([TOM]);
    await show([YOU, LEA, TOM]);
    expect(lines()).toEqual(['Tom live.reactions.hard', 'live.you live.reactions.love', 'Léa live.reactions.bravo']);
    await show([YOU, LEA, { ...TOM, reaction: 'love' }]);
    expect(lines()[0]).toBe('Tom live.reactions.love');
  });

  it('pendant le morceau suivant, celles d\'avant restent, dites comme telles, puis laissent la place', async () => {
    const { show, lines, past } = create();
    await show([], false);
    expect([lines(), past()]).toEqual([[], false]);
    await show([TOM]);
    await show([], false);
    expect([lines().length, past()]).toEqual([1, true]);
    await show([LEA]);
    expect([lines(), past()]).toEqual([['Léa live.reactions.bravo'], false]);
  });
});
