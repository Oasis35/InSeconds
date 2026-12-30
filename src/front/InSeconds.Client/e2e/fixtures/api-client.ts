import { expect } from '@playwright/test';
import { inSequence } from './sequence';

// CI utilise 5175 (port de l'API), local utilise 5177 (évite le conflit avec le dev normal)
export const BASE = process.env['CI'] ? 'http://localhost:5175' : 'http://localhost:5177';
// L'admin est un rôle sur le compte (piège 5) : les routes /api/e2e n'exigent ni Origin ni
// authentification, et l'hôte de test ignore ce Bearer.
const ADMIN_HEADERS = {
  Authorization: 'Bearer admin-token',
  'Content-Type': 'application/json',
};

/** Une partie démarrée : son identifiant, et les positions des morceaux qu'il reste à répondre. */
interface StartedGame {
  sessionId: number;
  remaining: number[];
}

/** Répond (réponse vide, palier 1 s) à chaque morceau restant de la partie, dans l'ordre. */
function submitEmptyAnswers(game: StartedGame, headers: Record<string, string>): Promise<void> {
  return inSequence(game.remaining, async (position) => {
    const submitRes = await fetch(`${BASE}/api/daily/sessions/${game.sessionId}/answers`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ position, listenedSeconds: 1, wasExtended: false, artist: null, title: null }),
    });
    if (!submitRes.ok) throw new Error(`submitAnswer failed: ${submitRes.status}`);
  });
}

/** Démarre (ou reprend) la partie du joueur identifié par ce cookie. */
async function startGame(headers: Record<string, string>): Promise<StartedGame> {
  const res = await fetch(`${BASE}/api/daily/sessions`, { method: 'POST', headers });
  if (!res.ok) throw new Error(`startSession failed: ${res.status}`);
  const session = (await res.json()) as { sessionId: number; tracks: unknown[]; nextPosition: number };
  const remaining = Array.from({ length: session.tracks.length - session.nextPosition + 1 }, (_, i) => session.nextPosition + i);
  return { sessionId: session.sessionId, remaining };
}

/** Crée un invité (cookie posé par `POST /api/players/guest`) : l'en-tête `Cookie` à rejouer. */
async function createGuestCookie(): Promise<string> {
  const res = await fetch(`${BASE}/api/players/guest`, { method: 'POST' });
  if (!res.ok) throw new Error(`createGuest failed: ${res.status}`);
  return res.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
}

/** Les liens que l'API envoie par email (adresse publique + chemin du front + jeton). */
const MAGIC_LINK = /https?:\/\/[^\s"'<>]+\/account\/login\/verify\?token=[\w-]+/;
const EMAIL_CHANGE_LINK = /https?:\/\/[^\s"'<>]+\/account\/confirm-email\?token=[\w-]+/;

export class ApiTestClient {
  /** Dernier lien lu par adresse : un nouveau lien est attendu tant qu'il n'a pas changé (chaque jeton est neuf). */
  private readonly lastLinks = new Map<string, string>();

  // Remise à zéro entre deux tests. Les parties et les joueurs partent mais le pool et le défi du jour restent (re-semés) :
  // `emptyPool` vide tout (aucun défi possible), `deleteChallenge` ne retire que le défi du jour (le pool, lui, reste).
  async reset(options: { deleteChallenge?: boolean; emptyPool?: boolean } = {}): Promise<void> {
    const emptyOnly = options.emptyPool === true;
    const res = await fetch(`${BASE}/api/e2e/${emptyOnly ? 'reset' : 'reseed'}`, { method: 'POST', headers: ADMIN_HEADERS });
    if (!res.ok) throw new Error(`E2E reset failed: ${res.status}`);
    if (options.deleteChallenge && !emptyOnly) {
      const deleted = await fetch(`${BASE}/api/e2e/delete-challenge`, { method: 'POST' });
      if (!deleted.ok) throw new Error(`E2E delete-challenge failed: ${deleted.status}`);
    }
    this.lastLinks.clear();
  }

  // Purge complète + re-seed : recrée tracks, défis et joueur dev dans l'ordre connu
  async reseed(): Promise<void> {
    const res = await fetch(`${BASE}/api/e2e/reseed`, {
      method: 'POST',
      headers: ADMIN_HEADERS,
    });
    if (!res.ok) throw new Error(`E2E reseed failed: ${res.status}`);
  }

  // Le token brut n'est jamais persisté en base (seul son hash l'est) : on relit l'URL dans le
  // dernier email capturé par l'hôte de test (/api/e2e/last-email). L'email part de l'outbox, donc un
  // peu après la réponse 204 : on attend qu'un lien différent du précédent apparaisse.
  getLastMagicLinkUrl(email: string): Promise<string> {
    return this.waitForNewLink(email, MAGIC_LINK, '/account/login/verify');
  }

  // Même principe que getLastMagicLinkUrl, pour le flux de changement d'email.
  getLastEmailChangeLinkUrl(email: string): Promise<string> {
    return this.waitForNewLink(email, EMAIL_CHANGE_LINK, '/account/confirm-email');
  }

  // `containing` : ne regarder que les emails qui portent ce lien, l'alerte d'une connexion arrivant à la même adresse.
  private async waitForNewLink(email: string, pattern: RegExp, containing: string): Promise<string> {
    const key = `${pattern.source}|${email.toLowerCase()}`;
    const previous = this.lastLinks.get(key);
    let found: string | undefined;
    await expect
      .poll(async () => {
        const res = await fetch(`${BASE}/api/e2e/last-email?to=${encodeURIComponent(email)}&containing=${encodeURIComponent(containing)}`);
        if (!res.ok) return undefined;
        const { htmlBody } = (await res.json()) as { htmlBody: string };
        const url = pattern.exec(htmlBody)?.[0];
        found = url !== previous ? url : undefined;
        return found;
      }, { message: `Aucun nouvel email à ${email}`, timeout: 15_000 })
      .toBeTruthy();
    this.lastLinks.set(key, found!);
    return found!;
  }

  /** Génère le défi du jour tout de suite (sans Hangfire). */
  async generateToday(): Promise<void> {
    const res = await fetch(`${BASE}/api/e2e/generate-today`, { method: 'POST' });
    if (!res.ok && res.status !== 422) throw new Error(`generate-today failed: ${res.status}`);
  }

  /**
   * Pose directement l'état de série d'un joueur (hôte de test) : les états du gel de série se testent sans simuler des jours de jeu.
   * `lastPlayedDaysAgo` : 1 = hier.
   */
  async setStreak(playerId: string, state: { streak: number; lastPlayedDaysAgo: number | null; freezes: number }): Promise<void> {
    const res = await fetch(`${BASE}/api/e2e/set-streak`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId, ...state }),
    });
    if (!res.ok) throw new Error(`set-streak failed: ${res.status}`);
  }

  /** Complète la partie du joueur identifié par son cookie (extrait depuis la page Playwright). */
  async completeSessionAs(cookieHeader: string): Promise<void> {
    const headers = { 'Content-Type': 'application/json', Cookie: cookieHeader };
    await submitEmptyAnswers(await startGame(headers), headers);
  }

  /** `GET /api/daily/stats/today` sans cookie (visiteur qui n'a pas joué). */
  async getTodayStatsAnonymously(): Promise<{ totalPlayers: number; tracks: unknown[] }> {
    const res = await fetch(`${BASE}/api/daily/stats/today`);
    if (!res.ok) throw new Error(`stats/today failed: ${res.status}`);
    return res.json();
  }

  /** Fait jouer une partie complète (réponses vides → 0 pt) à un nouvel invité. */
  async completeSessionAsNewGuest(): Promise<void> {
    const headers = { 'Content-Type': 'application/json', Cookie: await createGuestCookie() };
    await submitEmptyAnswers(await startGame(headers), headers);
  }

  /** Abandonne la partie du joueur identifié par son cookie. */
  async abandonSessionAs(cookieHeader: string): Promise<void> {
    const headers = { 'Content-Type': 'application/json', Cookie: cookieHeader };
    const game = await startGame(headers);

    // Une réponse d'abord : la partie est bien en cours, avec de quoi la reprendre.
    await submitEmptyAnswers({ sessionId: game.sessionId, remaining: game.remaining.slice(0, 1) }, headers);

    const abandonRes = await fetch(`${BASE}/api/daily/sessions/${game.sessionId}/abandon`, { method: 'POST', headers });
    if (!abandonRes.ok) throw new Error(`abandon failed: ${abandonRes.status}`);
  }

  /** Met ces morceaux du faux Deezer dans le sas « À valider » (aucun écran ne les y dépose) ; leur lecture part en arrière-plan. */
  async seedCandidates(items: readonly { deezerTrackId: number; priority?: 'A' | 'B' | 'C' }[]): Promise<void> {
    const res = await fetch(`${BASE}/api/e2e/seed-candidates`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items }),
    });
    if (!res.ok) throw new Error(`E2E seed-candidates failed: ${res.status}`);
  }

  /**
   * Ouvre ou ferme YouTube dans l'hôte de test (aucun écran ne l'écrit : Sources n'a que la lecture). Fermés par défaut ; `reset` ne touche pas aux réglages :
   * une spec qui les ouvre les referme à la fin.
   */
  async setYoutube(enabled: boolean, findClipsEnabled = false): Promise<void> {
    const res = await fetch(`${BASE}/api/e2e/youtube-settings`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled, findClipsEnabled }),
    });
    if (!res.ok) throw new Error(`E2E youtube-settings failed: ${res.status}`);
  }

  /** Ouvre ou ferme le live (fermé par défaut), avec le plus court compte à rebours permis ; une spec qui l'ouvre le referme à la fin. */
  async setLive(enabled: boolean, pauseSeconds = 3, pushEnabled = false): Promise<void> {
    const res = await fetch(`${BASE}/api/e2e/live-settings`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled, pauseSeconds, pushEnabled }),
    });
    if (!res.ok) throw new Error(`E2E live-settings failed: ${res.status}`);
  }

  /** La réponse du morceau en cours du live (« Artiste - Titre »), tiré au hasard dans le pool. */
  async liveAnswer(): Promise<string> {
    const res = await fetch(`${BASE}/api/e2e/live-track`);
    if (!res.ok) throw new Error(`E2E live-track failed: ${res.status}`);
    const { artist, title } = (await res.json()) as { artist: string; title: string };
    return `${artist} - ${title}`;
  }

  /**
   * Met ces morceaux du faux Deezer au vote des contributeurs : ils entrent dans le sas, attendent leur lecture, puis l'admin les soumet au vote.
   */
  async openVote(deezerTrackIds: readonly number[]): Promise<void> {
    await this.seedCandidates(deezerTrackIds.map(deezerTrackId => ({ deezerTrackId })));
    const login = await fetch(`${BASE}/api/e2e/login-as-admin`, { method: 'POST' });
    if (!login.ok) throw new Error(`login-as-admin failed: ${login.status}`);
    const Cookie = login.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
    const readyIds = async (attemptsLeft: number): Promise<number[]> => {
      const list = await fetch(`${BASE}/api/admin/catalogue/candidates`, { headers: { Cookie } });
      if (!list.ok) throw new Error(`candidates failed: ${list.status}`);
      const items = (await list.json()) as { id: number; deezerTrackId: number; status: string }[];
      const found = deezerTrackIds.map(id => items.find(item => item.deezerTrackId === id && item.status === 'ready')?.id).filter((id): id is number => id !== undefined);
      if (found.length === deezerTrackIds.length || attemptsLeft <= 1) return found;
      await new Promise(resolve => setTimeout(resolve, 200));
      return readyIds(attemptsLeft - 1);
    };
    const ids = await readyIds(50);
    if (ids.length < deezerTrackIds.length) throw new Error('openVote: candidates never became ready');
    const res = await fetch(`${BASE}/api/admin/catalogue/candidates/vote`, {
      method: 'PUT', headers: { Cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ candidateIds: ids, open: true }),
    });
    if (!res.ok) throw new Error(`openVote failed: ${res.status}`);
  }

  /** Le compte admin des tests, connecté hors du navigateur : son cookie ne touche pas celui de la page. */
  private async adminCookie(): Promise<string> {
    const login = await fetch(`${BASE}/api/e2e/login-as-admin`, { method: 'POST' });
    if (!login.ok) throw new Error(`login-as-admin failed: ${login.status}`);
    return login.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  }

  /** L'admin donne ce droit (`module.droit`, par exemple `catalogue.contribute`) à ce joueur. */
  async grantPermission(playerId: string, key: string): Promise<void> {
    const Cookie = await this.adminCookie();
    const res = await fetch(`${BASE}/api/admin/accounts/${playerId}/permissions/${key}`, { method: 'PUT', headers: { Cookie } });
    if (!res.ok) throw new Error(`grantPermission ${key} failed: ${res.status}`);
  }

  /** Écrit un réglage à chaud. Il survit à `reset` : le remettre à son défaut dans un `finally`. */
  async setSetting(key: string, value: unknown): Promise<void> {
    const res = await fetch(`${BASE}/api/admin/settings/${key}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json', Cookie: await this.adminCookie() }, body: JSON.stringify({ value }),
    });
    if (!res.ok) throw new Error(`setSetting ${key} failed: ${res.status}`);
  }

  /** Le journal des vérifications d'une playlist, avec des valeurs fictives (deux lignes : une lecture de la source, une vérification des extraits). */
  async seedPlaylistJournal(playlistId: number): Promise<void> {
    const res = await fetch(`${BASE}/api/e2e/seed-playlist-journal`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ playlistId }),
    });
    if (!res.ok) throw new Error(`seedPlaylistJournal failed: ${res.status}`);
  }

  /** Des remplacements automatiques à relire (écran « Remplacements ») : « Titre muet N » remplacé par « E2E Track 500x ». */
  async seedSubstitutions(count: number): Promise<void> {
    const res = await fetch(`${BASE}/api/e2e/seed-substitutions`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ count }),
    });
    if (!res.ok) throw new Error(`seedSubstitutions failed: ${res.status}`);
  }
}
