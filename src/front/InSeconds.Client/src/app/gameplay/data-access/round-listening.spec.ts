import { ListeningReporter, hintPatch } from './round-listening';

describe('ListeningReporter', () => {
  it('envoie les écoutes dans l\'ordre et attend qu\'elles soient parties', async () => {
    const sent: string[] = [];
    const reporter = new ListeningReporter(async (position, seconds) => { sent.push(`${position}:${seconds}`); });

    reporter.report(1, 0.5);
    reporter.report(1, 1);
    await reporter.settled();

    expect(sent).toEqual(['1:0.5', '1:1']);
    expect(reporter.isNew(1, 1)).toBe(false);
    expect(reporter.isNew(1, 3)).toBe(true);
  });

  it('un envoi en échec sera renvoyé au prochain palier, et un nouveau morceau repart de zéro', async () => {
    const reporter = new ListeningReporter(() => Promise.reject(new Error('réseau')));

    reporter.report(1, 1);
    await reporter.settled();
    expect(reporter.isNew(1, 1)).toBe(true);

    reporter.report(2, 3);
    reporter.forget(2);
    expect(reporter.isNew(2, 1)).toBe(true);
  });
});

describe('hintPatch', () => {
  it('« plus d\'indice » vide le stock, un autre refus se dit', () => {
    expect(hintPatch({ kind: 'limit' })).toEqual({ hintsRemaining: 0 });
    expect(hintPatch({ kind: 'locked' })).toEqual({ hintError: 'locked' });
    expect(hintPatch({ kind: 'error' })).toEqual({ hintError: 'error' });
  });
});
