import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { PlayersApi } from '../../account/data-access/players.api';
import { VersionService } from '../../core/version/version.service';
import { ADMIN_ROUTES } from './admin.routes';

describe('ADMIN_ROUTES', () => {
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    // Visiteur sans identité : l'écran d'accès s'affiche, le contenu des onglets n'est jamais instancié.
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'admin', children: ADMIN_ROUTES }]),
        { provide: PlayersApi, useValue: { getMe: async () => null, createGuest: async () => 'g1' } },
        { provide: VersionService, useValue: { allowReload: () => undefined } },
      ],
    });
    harness = await RouterTestingHarness.create();
  });

  async function landOn(url: string): Promise<string> {
    await harness.navigateByUrl(url);
    return TestBed.inject(Router).url;
  }

  it('mène /admin au tableau de bord', async () => {
    expect(await landOn('/admin')).toBe('/admin/dashboard');
  });

  it('redirige l\'ancienne adresse /admin?tab=pool vers le catalogue', async () => {
    expect(await landOn('/admin?tab=pool')).toBe('/admin/catalogue');
  });

  it('redirige l\'ancien /admin/pool vers le catalogue, page de la grille comprise', async () => {
    expect(await landOn('/admin/pool')).toBe('/admin/catalogue');
    expect(await landOn('/admin/pool?page=3')).toBe('/admin/catalogue?page=3');
  });

  it('garde les autres paramètres de l\'ancienne adresse', async () => {
    expect(await landOn('/admin?tab=pool&page=2')).toBe('/admin/catalogue?page=2');
  });

  it.each(['dashboard', 'joueurs'])('envoie ?tab=%s vers l\'onglet de ce nom', async tab => {
    expect(await landOn(`/admin?tab=${tab}`)).toBe(`/admin/${tab}`);
  });

  it('l\'ancienne feuille d\'un joueur mène à sa page', async () => {
    expect(await landOn('/admin/joueurs?joueur=a1')).toBe('/admin/joueurs/a1');
    expect(await landOn('/admin/joueurs/a1?detail=defi')).toBe('/admin/joueurs/a1?detail=defi');
  });

  it('les anciennes feuilles d\'un groupe et d\'une playlist mènent à leur page, la liste ouverte comprise', async () => {
    expect(await landOn('/admin/groupes?groupe=4')).toBe('/admin/groupes/4');
    expect(await landOn('/admin/playlists?playlist=12')).toBe('/admin/playlists/12');
    expect(await landOn('/admin/playlists?playlist=12&liste=silent')).toBe('/admin/playlists/12?detail=silent');
  });

  it('un groupe ou une playlist qui n\'est pas un nombre ramène à la liste', async () => {
    expect(await landOn('/admin/groupes/abc')).toBe('/admin/groupes');
    expect(await landOn('/admin/playlists/12x')).toBe('/admin/playlists');
    expect(await landOn('/admin/groupes?groupe=abc')).toBe('/admin/groupes');
  });

  it('l\'ancien onglet Défis mène à l\'accueil, avec ou sans ?tab=, mois ignoré', async () => {
    expect(await landOn('/admin?tab=defis')).toBe('/admin/dashboard');
    expect(await landOn('/admin/defis?mois=2026-10')).toBe('/admin/dashboard');
  });

  it('l\'ancien onglet Stats mène à Audience, l\'ancien Jeu à la page Défi (query string comprise)', async () => {
    expect(await landOn('/admin?tab=stats')).toBe('/admin/audience');
    expect(await landOn('/admin/stats')).toBe('/admin/audience');
    expect(await landOn('/admin/audience')).toBe('/admin/audience');
    expect(await landOn('/admin/jeu?mois=2026-10')).toBe('/admin/historique?mois=2026-10');
    expect(await landOn('/admin/historique')).toBe('/admin/historique');
  });

  it('l\'ancien onglet Actions mène aux Morceaux, où le cooldown se règle', async () => {
    expect(await landOn('/admin?tab=actions')).toBe('/admin/catalogue');
    expect(await landOn('/admin/actions')).toBe('/admin/catalogue');
  });

  it('garde les Thèmes et le sas À valider à leur adresse', async () => {
    expect(await landOn('/admin/themes?theme=3')).toBe('/admin/themes?theme=3');
    expect(await landOn('/admin/a-valider')).toBe('/admin/a-valider');
  });

  it('garde l\'onglet Groupes à son adresse', async () => {
    expect(await landOn('/admin/groupes')).toBe('/admin/groupes');
  });

  it('un onglet inconnu mène au tableau de bord', async () => {
    expect(await landOn('/admin?tab=nimporte-quoi')).toBe('/admin/dashboard');
    expect(await landOn('/admin/nimporte-quoi')).toBe('/admin/dashboard');
  });
});
