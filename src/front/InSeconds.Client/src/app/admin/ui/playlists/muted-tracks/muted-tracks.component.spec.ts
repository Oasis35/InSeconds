import { Component, signal } from '@angular/core';
import { AdminMutedTrack } from '../../../domain/muted-tracks';
import { renderHost } from '../../testing/host';
import { MutedTracksComponent } from './muted-tracks.component';

const many = (count: number): AdminMutedTrack[] => Array.from({ length: count }, (_, i) => ({ artist: `Artiste ${i + 1}`, title: `Titre ${i + 1}` }));

@Component({
  imports: [MutedTracksComponent],
  template: `<app-muted-tracks [tracks]="tracks()" [wide]="wide()" [resetKey]="key()" (exportRequested)="exports = exports + 1" />`,
})
class HostComponent {
  tracks = signal<AdminMutedTrack[] | null>(many(25));
  wide = signal(true);
  key = signal(1);
  exports = 0;
}

describe('MutedTracksComponent', () => {
  function render() {
    const rendered = renderHost(HostComponent);
    const rows = () => rendered.element.querySelectorAll('[data-testid="detail-silent"] li');
    const click = (testId: string) => {
      rendered.element.querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`)!.click();
      rendered.fixture.detectChanges();
    };
    const search = (value: string) => {
      const input = rendered.element.querySelector<HTMLInputElement>('[data-testid="muted-search"]')!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      rendered.fixture.detectChanges();
    };
    return { ...rendered, rows, click, search };
  }

  it('sur PC, des pages de 10', () => {
    const { rows, click, element } = render();

    expect(rows()).toHaveLength(10);
    expect(element.querySelector<HTMLButtonElement>('[data-testid="muted-previous"]')!.disabled).toBe(true);
    click('muted-next');
    click('muted-next');

    expect(rows()).toHaveLength(5);
    expect(rows()[0].textContent).toContain('Titre 21');
    expect(element.querySelector<HTMLButtonElement>('[data-testid="muted-next"]')!.disabled).toBe(true);
  });

  it('sur téléphone, 20 titres puis « Voir 20 de plus » jusqu\'au bout', () => {
    const { rows, click, host, fixture, element } = render();
    host.wide.set(false);
    host.tracks.set(many(45));
    fixture.detectChanges();

    expect(rows()).toHaveLength(20);
    click('muted-more');
    click('muted-more');

    expect(rows()).toHaveLength(45);
    expect(element.querySelector('[data-testid="muted-more"]')).toBeNull();
    expect(element.querySelector('[data-testid="muted-pager"]')).toBeNull();
  });

  it('la recherche revient à la première page ; aucune correspondance se dit', () => {
    const { rows, click, search, element } = render();
    click('muted-next');

    search('titre 2');
    expect(rows()[0].textContent).toContain('Titre 2');

    search('rien de tel');
    expect(rows()).toHaveLength(0);
    expect(element.querySelector('[data-testid="muted-no-match"]')).not.toBeNull();
  });

  it('une autre playlist repart sans recherche, à la première page', () => {
    const { rows, click, search, host, fixture, element } = render();
    search('titre');
    click('muted-next');

    host.key.set(2);
    fixture.detectChanges();

    expect(element.querySelector<HTMLInputElement>('[data-testid="muted-search"]')!.value).toBe('');
    expect(rows()[0].textContent).toContain('Titre 1');
  });

  it('« Exporter en CSV » est demandé à la page', () => {
    const { click, host } = render();

    click('muted-export');

    expect(host.exports).toBe(1);
  });

  it('aucun muet, ou source muette : un message, sans recherche ni export', () => {
    const { host, fixture, element } = render();

    host.tracks.set([]);
    fixture.detectChanges();
    expect(element.querySelector('[data-testid="detail-silent-none"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="muted-export"]')).toBeNull();

    host.tracks.set(null);
    fixture.detectChanges();
    expect(element.querySelector('[data-testid="muted-unavailable"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="muted-export"]')).toBeNull();
  });
});
