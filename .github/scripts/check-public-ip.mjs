// Aucune adresse IP publique dans le dépôt : celle du VPS permettrait de contourner Cloudflare. Le contrôle ne connaît pas
// l'adresse du VPS (aucun secret à garder) : il refuse toute adresse publique absente de public-ip-allowed.txt.
// Les journaux de la CI sont publics : seuls le fichier et la ligne sont affichés, jamais l'adresse.
//
//   git grep -zlI -e '' | node .github/scripts/check-public-ip.mjs     (-I : sans les fichiers binaires)
import { readFileSync } from 'node:fs';
import { BlockList, isIPv4, isIPv6 } from 'node:net';
import { pathToFileURL } from 'node:url';

const allowed = new BlockList();
for (const line of readFileSync(new URL('public-ip-allowed.txt', import.meta.url), 'utf8').split(/\r?\n/)) {
  if (line === '' || line.startsWith('#')) continue;
  const [address, prefix] = line.split('/');
  const family = isIPv6(address) ? 'ipv6' : 'ipv4';
  if (prefix === undefined) allowed.addAddress(address, family);
  else allowed.addSubnet(address, Number(prefix), family);
}

// L'en-tête des clients générés par NSwag porte des versions à quatre nombres.
const V4 = /(?<![\d.]|(?:toolchain|NJsonSchema|Newtonsoft\.Json) v)\d{1,3}(?:\.\d{1,3}){3}(?!\.?\d)/g;
// Une adresse IPv6 publique commence toujours par 2 ou 3.
const GLOBAL_V6 = /^[23][\da-f]{3}:/i;
// Le nom donné par OVH à ses serveurs mène à leur adresse.
const OVH_NAME = /\.vps\.ovh\.\w/i;

// « 129.0.0.0 » est une version de navigateur : une adresse en .0.0.0 n'est jamais celle d'une machine.
const publicV4 = (ip) => isIPv4(ip) && !ip.endsWith('.0.0.0') && !allowed.check(ip, 'ipv4');
const publicV6 = (ip) => isIPv6(ip) && GLOBAL_V6.test(ip) && !allowed.check(ip, 'ipv6');

function findsPublicV6(text) {
  // « <adresse>: joignable », « debian@<adresse>:/tmp »
  const candidate = text.endsWith(':') && !text.endsWith('::') ? text.slice(0, -1) : text;
  // « host:<adresse> », « ip6:<adresse> »
  return publicV6(isIPv6(candidate) ? candidate : candidate.replace(/^[a-z]\w*:/i, ''));
}

export function hasPublicIp(line) {
  return (line.match(V4) ?? []).some(publicV4) || line.split(/[^\w:]/).some(findsPublicV6) || OVH_NAME.test(line);
}

/** Les « fichier:ligne » qui portent une adresse publique. */
export function check({ files, read }) {
  return files.flatMap((file) => read(file).split('\n').flatMap((line, i) => (hasPublicIp(line) ? [`${file}:${i + 1}`] : [])));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = readFileSync(0, 'utf8').split('\0').filter(Boolean);
  if (files.length === 0) {
    console.log('::error::Aucun fichier reçu : le contrôle des adresses IP n’a rien lu.');
    process.exit(1);
  }
  const found = check({ files, read: (file) => readFileSync(file, 'utf8') });
  for (const place of found) {
    console.log(`::error::Adresse IP publique dans ${place} : à retirer (un exemple se prend dans 203.0.113.0/24 ou 2001:db8::/32 ; si ce n'est pas une adresse, l'ajouter à .github/scripts/public-ip-allowed.txt).`);
  }
  if (found.length > 0) process.exit(1);
  console.log(`Aucune adresse IP publique dans ${files.length} fichiers.`);
}
