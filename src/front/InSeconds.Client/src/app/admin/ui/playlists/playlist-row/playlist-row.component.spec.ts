import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { AdminPlaylist } from '../../../domain/admin-playlist';
import { adminPlaylist } from '../../../data-access/testing/fake-admin-playlists-api';
import { PlaylistRowComponent } from './playlist-row.component';

describe('PlaylistRowComponent', () => {
  function mount(playlist: AdminPlaylist, open = false) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(PlaylistRowComponent);
    const opened = vi.fn();
    fixture.componentRef.setInput('playlist', playlist);
    fixture.componentRef.setInput('open', open);
    fixture.componentInstance.opened.subscribe(opened);
    fixture.detectChanges();
    const row = fixture.nativeElement as HTMLElement;
    const text = (testId: string) => row.querySelector(`[data-testid="${testId}"]`)?.textContent ?? null;
    return { fixture, row, opened, text };
  }

  const problem = adminPlaylist({ id: 4, title: 'Années 80', creatorPseudo: 'Alice', playable: 38, silent: 2, problem: true });

  it('montre titre, déposant, jouables / muets et dernière vérification', () => {
    const { text } = mount(problem);
    expect(text('admin-playlist-title')).toBe('Années 80');
    expect(text('admin-playlist-owner')).toBe('Alice');
    expect(text('admin-playlist-counts')?.replace(/\s+/g, ' ')).toContain('38 / 2');
    expect(text('admin-playlist-checked')).toContain('20/12 09:00');
  });

  it('pendant la recherche d\'une version jouable, le nombre de muets est provisoire : ni rouge, ni « sans solution »', () => {
    const { row, text } = mount(adminPlaylist({ silent: 2, searching: true }));
    expect(text('admin-playlist-counts')?.replace(/\s+/g, ' ')).toContain('38 / 2…');
    expect(text('admin-playlist-searching')).toBe('admin.playlists.silentSearching');
    expect(row.querySelector('b')).toBeNull();
  });

  it('empilée, la ligne dit aussi le nombre de parties', () => {
    const { row } = mount(adminPlaylist({ sessions: 7 }));
    expect(row.textContent).toContain('admin.playlists.gamesCount');
  });

  it('une playlist disparue le dit, un déposant introuvable donne un trait', () => {
    const { row, text } = mount(adminPlaylist({ gone: true, creatorPseudo: null, playable: null, silent: null }));
    expect(row.querySelector('[data-testid="admin-playlist-gone"]')).not.toBeNull();
    expect(text('admin-playlist-owner')).toBe('-');
  });

  it('le titre et la ligne ouvrent la fiche, chacun une fois par clic', () => {
    const { row, opened } = mount(problem);
    (row.querySelector('[data-testid="open-playlist"]') as HTMLElement).click();
    expect(opened).toHaveBeenCalledTimes(1);
    row.click();
    expect(opened).toHaveBeenCalledTimes(2);
  });

  it('une fiche fermée : pas de fond, bouton non pressé', () => {
    const { row } = mount(problem);
    expect(row.style.background).toBe('');
    expect(row.querySelector('[data-testid="open-playlist"]')?.getAttribute('aria-pressed')).toBe('false');
  });

  it('la fiche ouverte donne un fond à la ligne et marque le bouton', () => {
    const { row } = mount(problem, true);
    expect(row.style.background).toContain('var(--bg-inactive)');
    expect(row.querySelector('[data-testid="open-playlist"]')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('un titre masqué aux joueurs est barré', () => {
    const { row } = mount({ ...problem, titleMasked: true });
    expect(row.querySelector('[data-testid="admin-playlist-title"]')?.classList).toContain('line-through');
  });
});
