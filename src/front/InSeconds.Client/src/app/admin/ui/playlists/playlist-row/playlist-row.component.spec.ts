import { Component, signal } from '@angular/core';
import { adminPlaylist } from '../../../data-access/testing/fake-admin-playlists-api';
import { renderHost } from '../../testing/host';
import { PlaylistRowComponent } from './playlist-row.component';

@Component({
  imports: [PlaylistRowComponent],
  template: `<ul><li appPlaylistRow [playlist]="playlist()" [open]="open()" (opened)="opens = opens + 1"></li></ul>`,
})
class HostComponent {
  playlist = signal(adminPlaylist({ id: 4, title: 'Années 80', creatorPseudo: 'Alice', playable: 38, silent: 2, problem: true }));
  open = signal(false);
  opens = 0;
}

describe('PlaylistRowComponent', () => {
  it('montre le titre, le déposant, les compteurs et la dernière vérification', () => {
    const { element } = renderHost(HostComponent);
    const row = element.querySelector('[data-testid="admin-playlist"]')!;
    expect(row.querySelector('[data-testid="admin-playlist-title"]')?.textContent).toBe('Années 80');
    expect(row.querySelector('[data-testid="admin-playlist-owner"]')?.textContent).toBe('Alice');
    expect(row.querySelector('[data-testid="admin-playlist-counts"]')?.textContent?.replace(/\s+/g, ' ')).toContain('38 / 2');
    expect(row.querySelector('[data-testid="admin-playlist-checked"]')?.textContent).toContain('20/12 09:00');
  });

  it('une playlist disparue se dit, un déposant introuvable donne un trait', () => {
    const { element, host, fixture } = renderHost(HostComponent);
    host.playlist.set(adminPlaylist({ id: 4, gone: true, creatorPseudo: null, playable: null, silent: null }));
    fixture.detectChanges();
    expect(element.querySelector('[data-testid="admin-playlist-gone"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="admin-playlist-owner"]')?.textContent).toBe('-');
  });

  it('le titre comme la ligne entière ouvrent la fiche, une fois par clic', () => {
    const { element, host, click } = renderHost(HostComponent);
    click('open-playlist');
    expect(host.opens).toBe(1);
    (element.querySelector('[data-testid="admin-playlist"]') as HTMLElement).click();
    expect(host.opens).toBe(2);
  });

  it('la ligne dont la fiche est ouverte a un fond, le bouton le dit', () => {
    const { element, host, fixture } = renderHost(HostComponent);
    const row = element.querySelector('[data-testid="admin-playlist"]') as HTMLElement;
    const button = element.querySelector('[data-testid="open-playlist"]')!;
    expect(button.getAttribute('aria-pressed')).toBe('false');
    host.open.set(true);
    fixture.detectChanges();
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(row.style.background).toContain('var(--bg-inactive)');
  });
});
