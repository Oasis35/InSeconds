/**
 * Les chemins qui portent un code de lien (invitation d'un groupe, défi sur playlist) : le code est remplacé par `{code}` avant d'être remonté
 * (un code lu dans Grafana suffirait à rejoindre le groupe). Les mêmes préfixes sont masqués par l'API (`LinkSecrets`).
 */
const SECRET_PREFIXES = ['/api/social/invitations/', '/ranking/join/', '/api/playlists/', '/p/', '/share/playlist/'];
/** Masque un chemin (« /ranking/join/ABCD2345 ») ou une adresse complète (« https://api…/api/social/invitations/ABCD2345/join ») : l'origine est gardée. */
export function maskLinkCodes(path: string): string {
  const origin = /^https?:\/\/[^/?#]+/i.exec(path)?.[0] ?? '';
  return origin + maskPath(path.slice(origin.length));
}

function maskPath(path: string): string {
  const lower = path.toLowerCase();
  for (const prefix of SECRET_PREFIXES) {
    if (!lower.startsWith(prefix)) continue;
    const rest = path.slice(prefix.length);
    const end = rest.indexOf('/');
    const segment = end < 0 ? rest : rest.slice(0, end);
    if (!segment) continue;
    return path.slice(0, prefix.length) + '{code}' + (end < 0 ? '' : rest.slice(end));
  }
  return path;
}
