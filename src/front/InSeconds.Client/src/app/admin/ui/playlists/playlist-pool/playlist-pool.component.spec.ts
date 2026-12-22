import { Component, signal } from '@angular/core';
import { AdminPoolTrack } from '../../../domain/admin-playlist';
import { renderHost } from '../../testing/host';
import { PlaylistPoolComponent } from './playlist-pool.component';

const base = { addedAt: '2026-12-01T10:00:00Z', checkedAt: null, replacementArtist: null, replacementTitle: null, replacementKind: null };
const replaced: AdminPoolTrack = { ...base, artist: 'A', title: 'T', state: 'replaced', replacementArtist: 'A2', replacementTitle: 'T2', replacementKind: 'close_version' };
const silent: AdminPoolTrack = { ...base, artist: 'B', title: 'muet', state: 'silent' };

@Component({ imports: [PlaylistPoolComponent], template: `<app-playlist-pool [tracks]="tracks()" />` })
class HostComponent {
  tracks = signal<readonly AdminPoolTrack[]>([replaced, silent]);
}

describe('PlaylistPoolComponent', () => {
  function render() {
    const rendered = renderHost(HostComponent);
    const rows = () => rendered.element.querySelectorAll('[data-testid="detail-pool"] li');
    return { ...rendered, rows };
  }

  it('montre le pool et la version jouable d\'un muet remplacé', () => {
    const { rows, element } = render();

    expect(rows()).toHaveLength(2);
    expect(element.querySelector('[data-testid="pool-replacement"]')?.textContent).toContain('A2 · T2');
  });

  it('se filtre sur les muets sans solution', () => {
    const { rows, click, element } = render();

    click('detail-pool-silent-only');

    expect(rows()).toHaveLength(1);
    expect(rows()[0].textContent).toContain('muet');
    expect(element.querySelector('[data-testid="detail-pool-silent-only"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(element.querySelector('[data-testid="detail-pool-none"]')).toBeNull();
  });

  it('filtre sans aucun muet : un message, pas une liste vide', () => {
    const { rows, click, element, host, fixture } = render();
    host.tracks.set([replaced]);
    fixture.detectChanges();

    click('detail-pool-silent-only');

    expect(rows()).toHaveLength(0);
    expect(element.querySelector('[data-testid="detail-pool-none"]')).not.toBeNull();
  });
});
