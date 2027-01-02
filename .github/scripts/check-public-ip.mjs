// Aucune adresse IP publique dans le dépôt : celle du VPS permettrait de contourner Cloudflare. Le contrôle ne connaît pas
// l'adresse du VPS (aucun secret à garder) : il refuse toute adresse publique, hors plages de Cloudflare et exemples listés ici.
// Les journaux de la CI sont publics : seuls le fichier et la ligne sont affichés, jamais l'adresse.
//
//   node .github/scripts/check-public-ip.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { BlockList, isIPv4, isIPv6 } from 'node:net';
import { pathToFileURL } from 'node:url';

const ALLOWED_V4 = [
  // Privées, locales, de documentation ou réservées
  '0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16', '172.16.0.0/12', '192.0.0.0/24', '192.0.2.0/24',
  '192.168.0.0/16', '198.18.0.0/15', '198.51.100.0/24', '203.0.113.0/24', '224.0.0.0/3',
  // Cloudflare (les mêmes que TrustedProxyNetworks.cs et le Caddyfile)
  '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18', '108.162.192.0/18',
  '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17', '162.158.0.0/15', '104.16.0.0/13',
  '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22',
  // Exemples des tests, et un tracé SVG qui a la forme d'une adresse
  '1.2.3.4/32', '8.8.8.8/32', '3.4.9.9/32',
];

const ALLOWED_V6 = [
  '2001:db8::/32', '2000::/128', // documentation, et le début de la plage publique cité plus bas
  '2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32', '2405:8100::/32', '2a06:98c0::/29', '2c0f:f248::/32',
];

function blockList(networks, family) {
  const list = new BlockList();
  for (const network of networks) {
    const [address, prefix] = network.split('/');
    list.addSubnet(address, Number(prefix), family);
  }
  return list;
}

const allowedV4 = blockList(ALLOWED_V4, 'ipv4');
const allowedV6 = blockList(ALLOWED_V6, 'ipv6');
const globalV6 = blockList(['2000::/3'], 'ipv6');

// Un « v » devant annonce une version à quatre nombres (en-tête des clients générés par NSwag).
const V4 = /(?<![\d.]|\bv)\d{1,3}(?:\.\d{1,3}){3}(?!\.?\d)/g;
const V6 = /(?<![\w:])[0-9a-f]{1,4}:[0-9a-f:]*:[0-9a-f:]*(?![\w:])/gi;

export function hasPublicIp(line) {
  // « 129.0.0.0 » est une version de navigateur : une adresse en .0.0.0 n'est jamais celle d'une machine.
  const v4 = (line.match(V4) ?? []).some((ip) => isIPv4(ip) && !ip.endsWith('.0.0.0') && !allowedV4.check(ip, 'ipv4'));
  return v4 || (line.match(V6) ?? []).some((ip) => isIPv6(ip) && globalV6.check(ip, 'ipv6') && !allowedV6.check(ip, 'ipv6'));
}

/** Les « fichier:ligne » qui portent une adresse publique. */
export function check({ files, read }) {
  return files.flatMap((file) => read(file).split('\n').flatMap((line, i) => (hasPublicIp(line) ? [`${file}:${i + 1}`] : [])));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // `git grep -I` écarte les fichiers binaires.
  const files = execFileSync('git', ['grep', '-zlI', '-e', ''], { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\0').filter(Boolean);
  const found = check({ files, read: (file) => readFileSync(file, 'utf8') });
  for (const place of found) {
    console.log(`::error::Adresse IP publique dans ${place} : à retirer (un exemple se prend dans 203.0.113.0/24 ou 2001:db8::/32).`);
  }
  if (found.length > 0) process.exit(1);
  console.log(`Aucune adresse IP publique dans ${files.length} fichiers.`);
}
