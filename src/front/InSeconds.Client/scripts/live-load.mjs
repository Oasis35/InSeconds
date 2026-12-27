// Charge du Live : N joueurs simulés rejoignent le train, gardent la connexion SignalR, relisent l'état et répondent, comme le
// téléphone. Contre l'hôte de test seulement (routes /api/e2e) : jamais contre le staging ni la prod.
// Usage : node scripts/live-load.mjs <adresse de l'API locale> ; réglages : PLAYERS (50), DURATION_SECONDS (180).
import { appendFileSync } from 'node:fs';
import { HttpTransportType, HubConnectionBuilder, LogLevel } from '@microsoft/signalr';

const base = new URL(process.argv[2] ?? 'http://localhost:5175');
if (!['localhost', '127.0.0.1'].includes(base.hostname)) throw new Error('Charge locale seulement : jamais le staging ni la prod.');
const players = Number(process.env.PLAYERS ?? 50);
const duration = Number(process.env.DURATION_SECONDS ?? 180) * 1000;
const origin = 'http://localhost:5176';

// Au-delà, le passage échoue : de quoi voir une dégradation nette, pas de juger la machine.
const MAX_P95_MS = 1000;
const MAX_PUSH_SPREAD_P95_MS = 2000;

const latencies = [];
const errors = new Map();
const arrivals = new Map(); // numéro de morceau -> instants d'arrivée par le direct
let answers = 0;
let pushes = 0;
let disconnects = 0;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const percentile = (values, p) => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor((values.length * p) / 100))] ?? 0;

async function call(path, { method = 'GET', cookie, body, measured = true } = {}) {
  const started = performance.now();
  const response = await fetch(new URL(path, base), {
    method,
    headers: { Origin: origin, ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  if (measured) latencies.push(performance.now() - started);
  return { status: response.status, cookie: response.headers.getSetCookie().map((c) => c.split(';')[0]).join('; '), json: text ? JSON.parse(text) : null };
}

/** Une préparation qui échoue arrête tout ; en jeu, un refus se compte. */
async function prepare(path, options) {
  const response = await call(path, { ...options, measured: false });
  if (response.status >= 300) throw new Error(`${path} : ${response.status}`);
  return response;
}

function count(path, response) {
  // 409 : le morceau a changé entre la lecture et l'envoi, ce qu'un téléphone rencontre aussi.
  if (response.status < 400 || response.status === 409) return;
  const key = `${response.status} ${path}`;
  errors.set(key, (errors.get(key) ?? 0) + 1);
}

async function createPlayer(index, admin) {
  const { cookie } = await prepare('/api/auth/dev-login', { method: 'POST', body: { email: `live${index}@e2e.test`, pseudo: `Charge${index}` } });
  const { json } = await prepare('/api/players/me', { cookie });
  await prepare(`/api/admin/accounts/${json.playerId}/permissions/players.tester`, { method: 'PUT', cookie: admin });
  return cookie;
}

async function play(cookie, until) {
  let stop = null;
  let answered = 0;
  const hub = new HubConnectionBuilder()
    .withUrl(new URL('/api/live/hub', base).href, { transport: HttpTransportType.WebSockets, skipNegotiation: true, headers: { Cookie: cookie, Origin: origin } })
    .configureLogging(LogLevel.None)
    .build();

  const act = async (state) => {
    const current = state?.stop;
    if (!current?.playing || current.reveal || current.sent || answered === current.number) return;
    answered = current.number;
    stop = current.number;
    await sleep(1000 + Math.random() * 6000);
    if (Date.now() > until || stop !== current.number) return;
    count('listening', await call('/api/live/listening', { method: 'POST', cookie, body: { stopNumber: current.number, listenedSeconds: 1 } }));
    const answer = await call('/api/live/answers', { method: 'POST', cookie, body: { stopNumber: current.number, listenedSeconds: 1, artist: 'E2E', title: 'Track' } });
    count('answers', answer);
    if (answer.status === 200) answers += 1;
  };
  const follow = (state) => void act(state).catch((error) => count(`action ${error.name}`, { status: 599 }));

  hub.on('state', (state) => {
    pushes += 1;
    const number = state.stop?.playing ? state.stop.number : null;
    if (number !== null && number !== stop) {
      stop = number;
      arrivals.set(number, [...(arrivals.get(number) ?? []), performance.now()]);
    }
    follow(state);
  });
  hub.onclose(() => {
    if (Date.now() < until) disconnects += 1;
  });

  const board = await call('/api/live/board', { method: 'POST', cookie });
  count('board', board);
  await hub.start();
  while (Date.now() < until) {
    const state = await call('/api/live', { cookie });
    count('state', state);
    // Comme le téléphone : un trajet fini, il rejoue.
    if (state.status === 200 && state.json.trip?.completed) count('board', await call('/api/live/board', { method: 'POST', cookie }));
    follow(state.json);
    await sleep(4000);
  }
  await hub.stop();
}

await prepare('/api/e2e/reseed', { method: 'POST' });
await prepare('/api/e2e/live-settings', { method: 'POST', body: { enabled: true, pauseSeconds: 3, pushEnabled: true } });
const { cookie: admin } = await prepare('/api/e2e/login-as-admin', { method: 'POST' });
const cookies = [];
for (let i = 0; i < players; i += 1) cookies.push(await createPlayer(i, admin));

const until = Date.now() + duration;
await Promise.all(cookies.map(async (cookie, i) => {
  await sleep((i * 5000) / players);
  await play(cookie, until);
}));

const spreads = [...arrivals.values()].filter((times) => times.length > 1).map((times) => Math.max(...times) - Math.min(...times));
const p95 = percentile(latencies, 95);
const spread = percentile(spreads, 95);
const problems = [
  ...[...errors].map(([key, n]) => `${n} réponse(s) ${key}`),
  ...(p95 > MAX_P95_MS ? [`requêtes trop lentes : p95 ${Math.round(p95)} ms`] : []),
  ...(spread > MAX_PUSH_SPREAD_P95_MS ? [`joueurs prévenus trop loin les uns des autres : p95 ${Math.round(spread)} ms`] : []),
  ...(disconnects ? [`${disconnects} coupure(s) du direct`] : []),
  ...(answers === 0 || pushes === 0 ? ['rien n\'a été joué ou rien n\'est arrivé par le direct'] : []),
];
const report = [
  `| Mesure | Valeur |`,
  `|---|---|`,
  `| Joueurs, durée | ${players}, ${duration / 1000} s |`,
  `| Requêtes (p50 / p95 / max) | ${latencies.length} (${Math.round(percentile(latencies, 50))} / ${Math.round(p95)} / ${Math.round(Math.max(...latencies))} ms) |`,
  `| Morceaux joués, réponses | ${arrivals.size}, ${answers} |`,
  `| Écart d'arrivée d'un morceau entre joueurs (p95) | ${Math.round(spread)} ms |`,
  `| Messages du direct, coupures | ${pushes}, ${disconnects} |`,
  `| Problèmes | ${problems.length ? problems.join(' ; ') : 'aucun'} |`,
].join('\n');
console.log(report);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${report}\n`);
process.exit(problems.length ? 1 : 0);
