import { SIGNATURE_RENEW_MARGIN_MS, isSignatureExpired, isSignatureExpiring, signatureExpiry } from './preview-signature';

const at = (expMs: number) => `https://cdnt-preview.dzcdn.net/api/1/1/a.mp3?hdnea=exp=${Math.floor(expMs / 1000)}~acl=/api/1/1/*~hmac=abc`;

describe('signature des adresses d\'extrait', () => {
  const now = 1_800_000_000_000;

  it('lit l\'expiration écrite dans l\'adresse, rien quand elle n\'y est pas', () => {
    expect(signatureExpiry(at(now))).toBe(now);
    expect(signatureExpiry('https://cdn.example/a.mp3')).toBeNull();
    expect(signatureExpiry('blob:http://localhost/x')).toBeNull();
  });

  it('une adresse dont la date est passée est expirée, une autre non', () => {
    expect(isSignatureExpired(at(now - 1000), now)).toBe(true);
    expect(isSignatureExpired(at(now + 60_000), now)).toBe(false);
    expect(isSignatureExpired('https://cdn.example/a.mp3', now)).toBe(false);
    expect(isSignatureExpired('blob:http://localhost/x', now)).toBe(false);
  });

  it('une adresse qui expire dans la marge (ou plus tôt) est à renouveler, pas une adresse encore longue ni sans date', () => {
    expect(isSignatureExpiring(at(now + SIGNATURE_RENEW_MARGIN_MS - 1000), SIGNATURE_RENEW_MARGIN_MS, now)).toBe(true);
    expect(isSignatureExpiring(at(now - 5000), SIGNATURE_RENEW_MARGIN_MS, now)).toBe(true);
    expect(isSignatureExpiring(at(now + 10 * 60_000), SIGNATURE_RENEW_MARGIN_MS, now)).toBe(false);
    expect(isSignatureExpiring('https://cdn.example/a.mp3', SIGNATURE_RENEW_MARGIN_MS, now)).toBe(false);
  });
});
