// node --test .github/scripts/check-public-ip.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { check, hasPublicIp } from './check-public-ip.mjs';

// Assemblées ici : écrites en entier, elles seraient refusées par le contrôle lui-même.
const V4 = [51, 15, 20, 30].join('.');
const V6 = ['2001', '41d0', '1', '2', '', '3'].join(':');

test('une adresse publique est refusée, où qu’elle soit dans la ligne', () => {
  for (const ip of [V4, V6]) {
    for (const line of [ip, `ssh debian@${ip}`, `HOST=${ip}`, `"${ip}",`, `L'adresse est ${ip}.`, `${ip}: joignable`, `debian@${ip}:/tmp`, `host:${ip}`, `ip6:${ip}`]) {
      assert.equal(hasPublicIp(line), true, line.replace(ip, '<ip>'));
    }
  }
  assert.equal(hasPublicIp(`http://${V4}:8080/health`), true);
  assert.equal(hasPublicIp(`http://[${V6}]/`), true);
  assert.equal(hasPublicIp(`${V4}/32`), true);
  assert.equal(hasPublicIp(`v${V4}`), true);
  assert.equal(hasPublicIp(['vps-1a2b3c4d', 'vps', 'ovh', 'net'].join('.')), true);
});

test('adresses privées, de documentation et de Cloudflare sont permises', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.18.0.5', '192.168.1.1', '203.0.113.7', '162.158.1.1', '104.16.0.1', '::1', 'fd00::1',
    '2001:db8::1', '2606:4700::1']) {
    assert.equal(hasPublicIp(ip), false, ip);
  }
});

test('versions, heures et tracés SVG ne sont pas des adresses', () => {
  for (const line of ['Chrome/129.0.0.0 Safari', '11.0.0', '10:22:45', 'M12 6l2.5-2.5M4.1 10.4l3.4-.9', 'a::before', 'std::vector', '1.2.3.4.5', `NSwag toolchain v${V4} (x)`]) {
    assert.equal(hasPublicIp(line), false, line);
  }
});

test('le résultat donne le fichier et la ligne, jamais l’adresse', () => {
  const tree = { 'a.md': `rien\n${V4}\n`, 'b.md': 'rien' };
  assert.deepEqual(check({ files: Object.keys(tree), read: (f) => tree[f] }), ['a.md:2']);
});
