/** Marge avant l'expiration à partir de laquelle une adresse est renouvelée avant d'être jouée : le temps de charger et de jouer un palier. */
export const SIGNATURE_RENEW_MARGIN_MS = 90_000;

/**
 * L'expiration d'une adresse signée de Deezer, en millisecondes Unix : elle est écrite dans l'adresse (`hdnea=exp=<secondes Unix>`, valable
 * 15 min, piège 14). `null` quand l'adresse n'en porte pas (adresse `blob:`, adresse d'un test).
 */
export function signatureExpiry(url: string): number | null {
  const exp = /[?&~]hdnea=exp=(\d+)/.exec(url)?.[1];
  return exp === undefined ? null : Number(exp) * 1000;
}

/**
 * L'adresse porte une signature Deezer déjà expirée. Son échec est attendu : la manche en redemande une fraîche d'elle-même, ce n'est pas
 * une panne à remonter. Une adresse fraîche refusée, elle, l'est.
 */
export function isSignatureExpired(url: string, nowMs = Date.now()): boolean {
  const expiry = signatureExpiry(url);
  return expiry !== null && expiry <= nowMs;
}

/** L'adresse expire dans moins de `marginMs` (ou a déjà expiré) : mieux vaut en demander une neuve avant de la jouer. */
export function isSignatureExpiring(url: string, marginMs = SIGNATURE_RENEW_MARGIN_MS, nowMs = Date.now()): boolean {
  const expiry = signatureExpiry(url);
  return expiry !== null && expiry - marginMs <= nowMs;
}
