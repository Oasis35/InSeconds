import { defer, firstValueFrom, of, throwError } from 'rxjs';
import { retrySubmission } from './retry-submission';

describe('retrySubmission', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  /** Un envoi qui échoue avec ces statuts, dans l'ordre, puis réussit. */
  const failing = (...statuses: number[]) => {
    const calls = { count: 0 };
    const request = defer(() => {
      const status = statuses[calls.count++];
      return status === undefined ? of('ok') : throwError(() => ({ status }));
    });
    return { calls, sent: firstValueFrom(request.pipe(retrySubmission())).catch((error: { status: number }) => error.status) };
  };

  it('renvoie après une coupure puis une erreur du serveur', async () => {
    const { calls, sent } = failing(0, 503);
    await vi.advanceTimersByTimeAsync(2000);
    expect(await sent).toBe('ok');
    expect(calls.count).toBe(3);
  });

  it('s\'arrête après deux renvois', async () => {
    const { calls, sent } = failing(500, 500, 500, 500);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await sent).toBe(500);
    expect(calls.count).toBe(3);
  });

  it('ne renvoie jamais un refus', async () => {
    const { calls, sent } = failing(409);
    expect(await sent).toBe(409);
    expect(calls.count).toBe(1);
  });
});
