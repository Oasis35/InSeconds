import { parsePromptMemory, shouldPrompt } from './notification-prompt';

describe('panneau des notifications (domaine)', () => {
  const base = { status: 'off' as const, gamesPlayed: 3, memory: null, today: '2026-12-25' };

  it.each([
    [{}, true],
    [{ status: 'needs-install' as const }, true],
    [{ status: 'on' as const }, false],
    [{ status: 'blocked' as const }, false],
    [{ status: 'unavailable' as const }, false],
    [{ gamesPlayed: 2 }, false],
    [{ memory: { count: 1, shownOn: '2026-12-12' } }, false],
    [{ memory: { count: 1, shownOn: '2026-12-11' } }, true],
    [{ memory: { count: 2, shownOn: '2026-01-01' } }, false],
  ])('%o donne %s', (change, expected) => {
    expect(shouldPrompt({ ...base, ...change })).toBe(expected);
  });

  it('oublie une mémoire illisible', () => {
    expect(parsePromptMemory(null)).toBeNull();
    expect(parsePromptMemory('{')).toBeNull();
    expect(parsePromptMemory('{"count":1}')).toBeNull();
    expect(parsePromptMemory('{"count":1,"shownOn":"2026-12-25"}')).toEqual({ count: 1, shownOn: '2026-12-25' });
  });
});
