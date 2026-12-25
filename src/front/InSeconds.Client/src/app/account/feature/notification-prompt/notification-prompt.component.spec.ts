import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { Subject } from 'rxjs';
import { SessionStore } from '../../../core/session/session.store';
import { StoragePort } from '../../../core/storage/storage.port';
import { ModalService } from '../../../ui/modal/modal.service';
import { fakeNotifications } from '../../data-access/testing/fake-notifications';
import { linkedPlayer } from '../../data-access/testing/fake-players-api';
import { NotificationPromptComponent, PROMPT_DELAY_MS, PROMPT_STORAGE_KEY } from './notification-prompt.component';

describe('NotificationPromptComponent', () => {
  afterEach(() => vi.useRealTimers());

  async function render(gamesPlayed: number, permissions: string[] = ['players.tester']) {
    const fake = fakeNotifications();
    const closed = new Subject<void>();
    const openSheet = vi.fn((_: unknown, _options?: { data: { accept: () => void } }) => ({ closed }));
    const values = new Map<string, string>();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(), ...fake.providers, { provide: ModalService, useValue: { openSheet } },
        { provide: StoragePort, useValue: { get: (key: string) => values.get(key) ?? null, set: (key: string, value: string) => values.set(key, value), remove: () => undefined } },
      ],
    });
    TestBed.inject(SessionStore).signedIn({ ...linkedPlayer, permissions });
    const fixture = TestBed.createComponent(NotificationPromptComponent);
    fixture.componentRef.setInput('gamesPlayed', gamesPlayed);
    vi.useFakeTimers();
    // Pas de `whenStable` ici : la minuterie du panneau est fausse, on avance le temps à la main.
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(PROMPT_DELAY_MS);
    return { openSheet, closed, values, ...fake };
  }

  it('propose après la 3e partie, le note et le compte', async () => {
    const { openSheet, values, api, closed } = await render(3);

    expect(openSheet).toHaveBeenCalledOnce();
    expect(values.get(PROMPT_STORAGE_KEY)).toContain('"count":1');
    expect(api.reportPrompt).toHaveBeenCalledWith('shown');
    closed.next();
    expect(api.reportPrompt).toHaveBeenCalledWith('later');
  });

  it('active au toucher', async () => {
    const { openSheet, push, api, closed } = await render(5);

    openSheet.mock.calls[0]![1]!.data.accept();
    closed.next();

    expect(push.subscribe).toHaveBeenCalled();
    expect(api.reportPrompt).not.toHaveBeenCalledWith('later');
  });

  it.each([
    [2, ['players.tester']],
    [5, []],
  ])('ne propose rien avec %i parties et les droits %o', async (games, permissions) => {
    const { openSheet } = await render(games, permissions);

    expect(openSheet).not.toHaveBeenCalled();
  });
});
