import { TestBed } from '@angular/core/testing';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { provideTranslateService } from '@ngx-translate/core';
import { ErrorReportingService } from '../../../core/errors/error-reporting.service';
import { DailyStoryShare, StoryShareResult } from '../../data-access/daily-story-share';
import { StoryData } from '../../domain/story';
import { StorySheetComponent } from './story-sheet.component';

const STORY: StoryData = {
  gameDay: '2026-12-27', score: 3240, recognised: 1, listenedSeconds: 10.5, betterThanPercent: null, bars: [],
  tracks: [{ result: 'both', listenedSeconds: 0.5, releaseYear: 1983 }, { result: 'none', listenedSeconds: 10, releaseYear: null }],
};

describe('StorySheetComponent', () => {
  const close = vi.fn();
  const share = vi.fn<(file: File) => Promise<StoryShareResult>>();

  async function open() {
    close.mockReset();
    TestBed.configureTestingModule({
      imports: [StorySheetComponent],
      providers: [
        provideTranslateService(),
        { provide: DIALOG_DATA, useValue: { story: STORY, lang: 'fr' } },
        { provide: DialogRef, useValue: { close, containerInstance: {} } },
        { provide: ErrorReportingService, useValue: { report: vi.fn() } },
      ],
    });
    TestBed.overrideComponent(StorySheetComponent, { set: { providers: [{ provide: DailyStoryShare, useValue: { share } }] } });
    const fixture = TestBed.createComponent(StorySheetComponent);
    const host = fixture.nativeElement as HTMLElement;
    const find = (id: string) => host.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`);
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(find('story-challenge')).not.toBeNull();
    });
    const tap = async (id: string) => {
      find(id)!.click();
      await fixture.whenStable();
    };
    return { find, tap, status: () => find('story-status')!.textContent!.trim() };
  }

  it('trois vignettes, « Le défi » choisie, et le partage envoie celle qu\'on touche', async () => {
    share.mockReset().mockResolvedValue({ outcome: 'shared', linkCopied: true });
    const { find, tap } = await open();

    expect(['score', 'challenge', 'seconds'].map(v => find(`story-${v}`)!.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
    await tap('story-seconds');
    await tap('story-send');

    const file = share.mock.calls[0][0];
    expect([file.name, file.type]).toEqual(['inseconds-2026-12-27-seconds.png', 'image/png']);
    expect(close).toHaveBeenCalled();
  });

  it('un double toucher n\'envoie qu\'une fois', async () => {
    share.mockReset().mockReturnValue(new Promise<StoryShareResult>(() => {}));
    const { find } = await open();

    find('story-send')!.click();
    find('story-send')!.click();

    expect(share).toHaveBeenCalledTimes(1);
  });

  it('libère les adresses des vignettes à la fermeture', async () => {
    const revoke = vi.spyOn(URL, 'revokeObjectURL');
    await open();

    TestBed.resetTestingModule();

    expect(revoke).toHaveBeenCalledTimes(3);
    revoke.mockRestore();
  });

  it.each([
    [{ outcome: 'downloaded', linkCopied: true }, 'daily.story.downloaded'],
    [{ outcome: 'downloaded', linkCopied: false }, 'daily.story.downloadedNoLink'],
    [{ outcome: 'shared', linkCopied: false }, 'daily.story.linkFailed'],
    [{ outcome: 'failed', linkCopied: true }, 'daily.story.failed'],
    [{ outcome: 'cancelled', linkCopied: true }, 'daily.story.linkHint'],
  ] as const)('%o : le panneau reste ouvert et le dit', async (result, message) => {
    share.mockReset().mockResolvedValue(result);
    const { tap, status } = await open();

    await tap('story-send');

    expect(status()).toBe(message);
    expect(close).not.toHaveBeenCalled();
  });
});
