import { Page, Locator } from '@playwright/test';

const BASE = process.env['CI'] ? 'http://localhost:5175' : 'http://localhost:5177';
// L'admin est un rôle sur le compte (piège 5), relu à chaque requête : aucun en-tête Origin n'est exigé ici.

export class AdminPage {
  readonly logoutButton: Locator;
  readonly notLoggedInMessage: Locator;
  readonly accessDeniedMessage: Locator;
  readonly browserIdLabel: Locator;

  constructor(readonly page: Page) {
    this.logoutButton = page.getByRole('button', { name: 'Se déconnecter' });
    this.notLoggedInMessage = page.getByRole('heading', { name: "Connecte-toi d'abord" });
    this.accessDeniedMessage = page.getByRole('heading', { name: 'Accès refusé' });
    this.browserIdLabel = page.getByText('Ton identifiant navigateur :');
  }

  // Attend l'affichage de l'ID navigateur (BrowserIdComponent) : sans cookie, il appelle
  // GET /api/players/me sans peek, qui crée un invité et pose son cookie authToken. Tant que
  // cette réponse n'est pas revenue, un login() enchaîné juste derrière était instable : si
  // elle arrivait après POST /api/e2e/login-as-admin, son Set-Cookie écrasait le cookie admin
  // (course → /admin affichait « Connecte-toi d'abord », timeout sur « Se déconnecter »).
  // L'ID n'est rendu qu'une fois playerId résolu, donc aucun Set-Cookie ne reste en vol.
  async goto(): Promise<void> {
    await this.page.goto('/admin');
    await this.browserIdLabel.waitFor({ state: 'visible' });
  }

  // Raccourci E2E-only : crée/réutilise un compte lié dédié aux tests avec IsAdmin=true
  // et pose son cookie directement (POST /api/e2e/login-as-admin, cf. Features/E2E/ResetEndpoint.cs),
  // sans passer par le formulaire mot de passe qui n'existe plus. page.request partage le
  // cookie jar du contexte navigateur : le Set-Cookie de la réponse s'applique à `page`.
  async login(): Promise<void> {
    const res = await this.page.request.post(`${BASE}/api/e2e/login-as-admin`, {
      headers: { Authorization: 'Bearer admin-token' },
    });
    if (!res.ok()) throw new Error(`login-as-admin failed: ${res.status()}`);

    await this.page.goto('/admin');
    await this.page.getByTestId('admin-rail').waitFor({ state: 'visible' });
  }

  /** Une page de la navigation (le rail de gauche, sur PC : les E2E tournent à 1280 px), avec ou sans son effectif (« À valider · 12 ») ou sa pastille d'état (« Système »). */
  tab(name: string): Locator {
    return this.page.getByTestId('admin-rail').getByRole('link', { name: new RegExp(`^${name}( |$)`) });
  }

  async clickTab(name: string): Promise<void> {
    await this.tab(name).click();
  }

  /** La page Système : le panneau technique complet, l'identifiant du navigateur et la déconnexion. */
  async openSystem(): Promise<void> {
    await this.tab('Système').click();
    await this.techPanel().waitFor({ state: 'visible' });
  }

  // Pool
  poolSearchInput(): Locator {
    return this.page.getByPlaceholder('Rechercher artiste ou titre...');
  }

  poolFilterPreview(): Locator {
    return this.page.locator('select').filter({ hasText: 'Tous les extraits' });
  }

  poolFilterStatus(): Locator {
    return this.page.locator('select').filter({ hasText: 'Tous les statuts' });
  }

  poolFilterGenre(): Locator {
    return this.page.locator('select').filter({ hasText: 'Tous les genres' });
  }

  poolFilterPlayedBy(): Locator {
    return this.page.locator('select').filter({ hasText: 'Joué par : tous' });
  }

  /** Le sélecteur de vue du pool (Pool, Daily) : « Pool » est le pool général, les autres sont les vues d'un mode. */
  poolView(name: string): Locator {
    return this.page.getByRole('tab', { name, exact: true });
  }

  addButton(): Locator {
    return this.page.getByRole('button', { name: '+ Ajouter' });
  }

  poolFilterLastUsedFrom(): Locator {
    return this.page.getByLabel('Utilisé depuis le');
  }

  poolFilterLastUsedTo(): Locator {
    return this.page.getByLabel('Utilisé jusqu\'au');
  }

  poolColumnHeader(name: string): Locator {
    return this.page.getByRole('columnheader', { name: new RegExp(name, 'i') });
  }

  /** La feuille de détail d'un morceau (plein écran sur téléphone, panneau à droite sur PC). */
  trackDetail(): Locator {
    return this.page.getByTestId('admin-detail');
  }

  /** Ouvre la feuille d'un morceau par le nom de son artiste : sur téléphone (carte) ou dans la vue d'un mode ; le pool général sur PC n'a plus de feuille (ses actions sont sur la ligne). */
  async openTrack(artist: string): Promise<void> {
    await this.poolItem(artist).getByTestId('open-track').click();
    await this.trackDetail().waitFor({ state: 'visible' });
  }

  /** Le morceau dans la liste : une ligne du tableau sur PC (`lg`, 1024 px), une carte sur téléphone. */
  poolItem(artist: string): Locator {
    const phone = (this.page.viewportSize()?.width ?? 1280) < 1024;
    return phone ? this.page.getByTestId('pool-card').filter({ hasText: artist }) : this.poolRow(artist);
  }

  poolRow(artist: string): Locator {
    return this.page.getByRole('row').filter({ has: this.page.getByRole('cell', { name: artist, exact: true }) });
  }

  // Morceaux : le cooldown, replié en une ligne en haut de l'onglet
  cooldownSetting(): Locator {
    return this.page.getByTestId('cooldown-setting');
  }

  async openCooldownSetting(): Promise<void> {
    await this.cooldownSetting().locator('summary').click();
  }

  trackCooldownInput(): Locator {
    return this.page.getByLabel('Part du catalogue en cooldown');
  }

  saveCooldownButton(): Locator {
    return this.page.getByRole('button', { name: 'Enregistrer' });
  }

  // Panneau de recherche/ajout (bandeau intégré, placeholder distinct du filtre pool)
  addPanelSearchInput(): Locator {
    return this.page.getByPlaceholder('Rechercher sur Deezer...');
  }

  addPanelAddButton(): Locator {
    return this.page.getByRole('button', { name: 'Ajouter', exact: true });
  }

  // Suppression
  deleteModal(): Locator {
    return this.page.getByText('Confirmer la suppression');
  }

  confirmDeleteButton(): Locator {
    return this.page.getByRole('button', { name: 'Supprimer' }).last();
  }

  cancelDeleteButton(): Locator {
    return this.page.getByRole('button', { name: 'Annuler' });
  }

  // Modification (artiste / titre)
  editModalTitle(): Locator {
    return this.page.getByRole('heading', { name: 'Modifier le morceau' });
  }

  editTitleInput(): Locator {
    return this.page.getByLabel('Titre', { exact: true });
  }

  editSaveButton(): Locator {
    return this.page.getByRole('button', { name: 'Enregistrer' });
  }

  // Panneau technique (page Système)
  techPanel(): Locator {
    return this.page.getByTestId('admin-tech-panel');
  }

  // Défis - bouton créer
  createChallengeButton(): Locator {
    return this.page.getByRole('button', { name: /Créer le défi|Générer/ }).first();
  }

  // Identifiant du navigateur (BrowserIdComponent) - visible sur l'écran de login et dans le shell.
  // Span (pas bouton) montrant les 8 premiers caractères du PlayerId (hex, sans tiret) - le
  // filtre de tag distingue ce span des chips joueurs de Jour, qui sont des <button>.
  browserIdShort(): Locator {
    return this.page.locator('span.font-mono').filter({ hasText: /^[0-9a-f]{8}$/ });
  }

  browserIdCopyButton(): Locator {
    return this.page.getByRole('button', { name: /^Copier$|^Copié !$/ });
  }

  // Chip joueur dans le détail du jour de Jour - bouton contenant l'ID court.
  playerChip(shortId: string): Locator {
    return this.page.getByRole('button', { name: new RegExp(shortId) });
  }

  /**
   * Choisit un jour dans le calendrier de la date, sur Jour (PC : les E2E tournent sur un écran large) ; le calendrier s'ouvre
   * sur le mois du jour affiché (aujourd'hui), et `dateIso` peut être du mois précédent (J-2 un 1er du mois).
   */
  async openDay(dateIso: string): Promise<void> {
    const today = new Date().toISOString().slice(0, 10);
    await this.page.getByTestId('day-picker-toggle').click();
    if (dateIso.slice(0, 7) !== today.slice(0, 7)) {
      await this.page.getByTestId('calendar-previous').click();
    }
    const dayNumber = String(Number(dateIso.slice(8, 10)));
    await this.page.getByTestId('calendar-day').filter({ hasText: new RegExp(`^${dayNumber}$`) }).click();
    // Aujourd'hui n'est pas dans l'adresse ; un autre jour y est écrit (`?jour=`) une fois les chiffres lus.
    if (dateIso !== today) await this.page.waitForURL(new RegExp(`[?&]jour=${dateIso}`));
    await this.page.getByTestId('day-detail').waitFor({ state: 'visible' });
  }

  /** Affiche un jour de Jour et rend le détail du défi à droite (répartition, joueurs, morceaux du jour). */
  async challengeRow(dateIso: string): Promise<Locator> {
    await this.openDay(dateIso);
    return this.page.getByTestId('day-detail');
  }

  /** La ligne « Chiffres figés le … » (ou « en direct ») du détail des chiffres du jour. */
  frozenLine(): Locator {
    return this.page.getByTestId('kpi-frozen');
  }

  /** L'erreur du dernier recalcul du jour affiché, sous la date. */
  recomputeError(): Locator {
    return this.page.getByTestId('recompute-error');
  }

  /** Ouvre le menu « ⋯ » de la carte du jour. */
  async openDayMenu(): Promise<void> {
    await this.page.getByTestId('day-actions-toggle').click();
  }

  /** Lance le recalcul du jour affiché : le menu « ⋯ », l'entrée, puis la confirmation. */
  async recomputeDay(): Promise<void> {
    await this.openDayMenu();
    await this.page.getByTestId('recompute-link').click();
    await this.page.getByTestId('recompute-yes').click();
  }

  /** Lance le recalcul de tous les jours figés : le menu « ⋯ », l'entrée, puis la confirmation. */
  async recomputeAllDays(): Promise<void> {
    await this.openDayMenu();
    await this.page.getByTestId('recompute-all-link').click();
    await this.page.getByTestId('recompute-all-yes').click();
  }

  // Helpers API directs (évite de passer par l'UI pour le setup)
  async apiReseed(): Promise<void> {
    const res = await fetch(`${BASE}/api/e2e/reseed`, {
      method: 'POST',
      headers: { Authorization: 'Bearer admin-token', 'Content-Type': 'application/json' },
    });
    if (!res.ok) throw new Error(`reseed failed: ${res.status}`);
  }

  // Les réglages sont relus à chaud : pour vérifier que le nouveau cooldown s'applique, on repasse par le pool, dont
  // les dates de déblocage sont calculées avec la valeur courante. La route exige le cookie admin : on passe par la requête
  // de la page, qui partage le cookie du navigateur (login() l'a posé).
  /** Les dates (aaaa-mm-jj) de tous les défis en base, par la route de l'historique (cookie admin de la page). */
  async apiGetChallengeDates(): Promise<string[]> {
    const res = await this.page.request.get(`${BASE}/api/admin/daily/challenges`);
    if (!res.ok()) throw new Error(`get challenges failed: ${res.status()}`);
    const challenges = await res.json() as { date: string }[];
    return challenges.map(c => c.date);
  }

  async apiGetPoolUnlockDate(deezerTrackId: number): Promise<string | null | undefined> {
    const res = await this.page.request.get(`${BASE}/api/admin/catalogue/tracks`);
    if (!res.ok()) throw new Error(`get tracks failed: ${res.status()}`);
    // Le pool donne l'usage mode par mode : la date de déblocage est celle du Daily (le cooldown est sa règle).
    const tracks = await res.json() as { deezerTrackId: number; usages: { mode: string; unlockDate: string | null }[] }[];
    return tracks.find(t => t.deezerTrackId === deezerTrackId)?.usages.find(u => u.mode === 'daily')?.unlockDate;
  }
}
