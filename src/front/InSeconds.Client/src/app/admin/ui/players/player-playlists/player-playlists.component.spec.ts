import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { PlayerPlaylists } from '../../../domain/player-modes';
import { isTranslated } from '../../../domain/testing/translations';
import { PlayerPlaylistsComponent } from './player-playlists.component';

describe('PlayerPlaylistsComponent', () => {
  function render(playlists: PlayerPlaylists | null): HTMLElement {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideTranslateService()] });
    const fixture = TestBed.createComponent(PlayerPlaylistsComponent);
    fixture.componentRef.setInput('playlists', playlists);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const found: PlayerPlaylists = {
    created: 3, games: 2, atOthers: 1,
    playlists: [{ id: 13, title: 'Années 2000', challenges: 2, games: 9 }, { id: 14, title: 'Rap FR', challenges: 1, games: 1 }],
    recent: [
      { title: 'Disney', creator: 'Léa', startedAt: '2026-12-19T12:00:00Z', status: 'Completed', score: 580 },
      { title: 'Rap FR', creator: null, startedAt: '2026-12-18T12:00:00Z', status: 'Abandoned', score: null },
    ],
  };

  it('ses défis mènent à leur fiche, avec leurs parties', () => {
    const rows = render(found).querySelectorAll<HTMLAnchorElement>('[data-testid="player-playlist"]');
    expect(rows[0].getAttribute('href')).toBe('/admin/playlists?playlist=13');
    expect(rows[0].textContent).toContain('admin.players.playlists.games.other');
    expect(rows[1].textContent).toContain('admin.players.playlists.challenges.one');
    for (const key of ['games.one', 'games.other', 'challenges.one', 'challenges.other']) expect(isTranslated(`admin.players.playlists.${key}`)).toEqual({ fr: true, en: true });
  });

  it('ses parties : le pseudo de l\'auteur chez un autre, l\'état sans score', () => {
    const rows = render(found).querySelectorAll('[data-testid="player-playlist-game"]');
    expect(rows[0].textContent).toContain('Disney · Léa');
    expect(rows[0].textContent).toContain('19/12');
    expect(rows[0].textContent).toContain('580');
    expect(rows[1].textContent).not.toContain('·');
    expect(rows[1].textContent).toContain('admin.players.status.Abandoned');
  });

  it('sans défi, pas de titre pour rien ; sans partie récente, le dit', () => {
    const element = render({ ...found, playlists: [], recent: [] });
    expect(element.querySelectorAll('h3')).toHaveLength(1);
    expect(element.querySelector('[data-testid="player-playlist-empty"]')).not.toBeNull();
  });

  it('rien avant la lecture', () => {
    expect(render(null).textContent?.trim()).toBe('');
  });
});
