import { TestBed } from '@angular/core/testing';
import { ClipboardService } from '../../core/clipboard/clipboard.service';
import { ShareService } from '../../core/share/share.service';
import { DailyStoryShare, STORY_LINK } from './daily-story-share';

describe('DailyStoryShare', () => {
  it('copie le lien marqué story puis envoie l\'image, sans attendre la copie', async () => {
    const calls: string[] = [];
    let copied!: (ok: boolean) => void;
    const copy = vi.fn((text: string) => { calls.push(text); return new Promise<boolean>(resolve => { copied = resolve; }); });
    const shareFile = vi.fn(() => { calls.push('share'); return Promise.resolve('shared' as const); });
    TestBed.configureTestingModule({
      providers: [DailyStoryShare, { provide: ClipboardService, useValue: { copy } }, { provide: ShareService, useValue: { shareFile } }],
    });

    const result = TestBed.inject(DailyStoryShare).share(new File([], 'a.png'));

    expect(calls).toEqual([STORY_LINK, 'share']);
    expect(STORY_LINK).toContain('/daily?utm_source=story');
    copied(true);
    expect(await result).toEqual({ outcome: 'shared', linkCopied: true });
  });
});
