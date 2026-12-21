import { describeAudioError, describeStall, probePreview } from './audio-diagnostics';

/** Ce que le lecteur remonte d'un son lent, coupé ou en échec : jamais l'adresse de l'extrait. */
describe('diagnostics du lecteur', () => {
  describe('describeStall', () => {
    const timings = (over: Partial<Parameters<typeof describeStall>[1]> = {}) =>
      ({ startedAt: 0, firstSoundAt: 300, waitingSince: null, stalls: 0, stallMs: 0, ...over });

    it('rien à dire sur un palier qui démarre vite, sans coupure', () => {
      expect(describeStall(1, timings(), 1300)).toBeNull();
    });

    it('décrit un démarrage lent', () => {
      expect(describeStall(1.5, timings({ firstSoundAt: 2140 }), 3000))
        .toBe('AudioStall: palier 1.5 s, premier son après 2100 ms, aucune coupure');
    });

    it('décrit les coupures en route', () => {
      expect(describeStall(5, timings({ stalls: 1, stallMs: 870 }), 6000))
        .toBe('AudioStall: palier 5 s, premier son après 300 ms, 1 coupure (900 ms)');
      expect(describeStall(5, timings({ stalls: 3, stallMs: 2420 }), 8000))
        .toBe('AudioStall: palier 5 s, premier son après 300 ms, 3 coupures (2400 ms)');
    });

    it('un son qui ne sort jamais compte jusqu\'à la fin du palier', () => {
      expect(describeStall(1, timings({ firstSoundAt: null }), 2000))
        .toBe('AudioStall: palier 1 s, premier son après 2000 ms, aucune coupure');
    });
  });

  describe('probePreview', () => {
    const url = 'https://cdnt-preview.dzcdn.net/api/1/extrait.mp3?hdnea=exp=1~hmac=secret';

    it('donne le statut HTTP et le type du CDN, sans l\'adresse, en ne demandant qu\'un octet', async () => {
      const fetchFn = vi.fn(async () => new Response('<html>refus</html>', { status: 403, headers: { 'content-type': 'text/html; charset=utf-8' } }));

      const result = await probePreview(url, fetchFn);

      expect(result).toBe(', HTTP 403 (text/html)');
      expect(result).not.toContain('hdnea');
      expect(fetchFn).toHaveBeenCalledWith(url, expect.objectContaining({ headers: { Range: 'bytes=0-0' }, credentials: 'omit' }));
    });

    it('signale une requête qui n\'aboutit pas (réseau, CORS, bloqueur)', async () => {
      const fetchFn = vi.fn(async () => { throw new TypeError('Failed to fetch ' + url); });

      expect(await probePreview(url, fetchFn)).toBe(', HTTP injoignable (TypeError)');
    });

    it('ne sonde rien pour une adresse qui n\'est pas http(s)', async () => {
      const fetchFn = vi.fn();

      expect(await probePreview('blob:http://localhost/x', fetchFn)).toBe('');
      expect(fetchFn).not.toHaveBeenCalled();
    });
  });

  describe('describeAudioError', () => {
    it('nomme le code MediaError, ou l\'exception de play()', () => {
      const mediaError = Object.create(MediaError.prototype, { code: { value: 4 } }) as MediaError;
      expect(describeAudioError('chargement', mediaError)).toBe('AudioError: chargement, MEDIA_ERR_SRC_NOT_SUPPORTED');
      expect(describeAudioError('lecture', new DOMException('refusé', 'NotAllowedError'))).toBe('AudioError: lecture, NotAllowedError');
      expect(describeAudioError('chargement', null)).toBe('AudioError: chargement, inconnue');
    });
  });
});
